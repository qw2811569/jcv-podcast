#!/usr/bin/env node
import { readActiveRepairRevision, revisionJobPrior, revisionOwnedSourceMatches } from './lib/ep64-repair-revision.mjs'
import { IMPLEMENTED_STEPS } from './lib/evaluation-plan.mjs'
import validateCoworkBriefSchema, {SCHEMA_SHA256 as COWORK_BRIEF_SCHEMA_SHA256} from './vendor/cowork-brief-validator.mjs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const seriesProfile = role => require('./lib/weekly-taiwan-watch.mjs').seriesProfile(role)
import { fridayArtifactFileForPath } from './lib/friday-copy-amendment.mjs'
// 圖卡獨立 consumer：研究交出後啟動 Code 雙模型，不佔用 Cowork 寫稿入口。
import { resolveFridayCardGeneration, prepareFridayCardGeneration, activateFridayCardGeneration, readFridayGenerationArchive } from './lib/friday-card-generation.mjs'
import { FRIDAY_CARD_ROLES, fridayCardsWindow, fridayCardReviewInstructions } from './lib/friday-cards-policy.mjs'
import { hasFridayCopy, resolveFridayCopy } from './lib/friday-copy-amendment.mjs'
import { bindResearchCardOwner, resolveFridayCardLifecycle, RESEARCH_CARD_ROLE, RESEARCH_CARD_SCHEMA } from './lib/research-card-lane.mjs'
import { verifyResearchCardCompletion, authorWritingResearchProof, sealResearchFromAuthorWriting } from './lib/research-card-completion.mjs'
import { acquireCardWriter } from './lib/card-writer-lease.mjs'
import { fullCardDirectory, fullCardImportPath, sealResearchImport, readResearchImport, importedResearchHash } from './lib/research-card-full-import.mjs'
import { inspectDeliveryEvidence } from './lib/delivery-evidence-read.mjs'
import { acquireGuard, releaseGuard } from './cowork-session-guard.mjs'
import { isCardArtifactRel } from './lib/card-artifact-classification.mjs'
import fs from 'node:fs'
import { AUTHOR_TRANSACTION_RELATIVE } from './lib/podcast-author-policy.mjs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { buildManifest, loadEpisodeContract, staticManifestDescriptorMatches } from './lib/episode-contract.mjs'
import { hasBoundSourceFreeze, readActiveBoundMethodSnapshots } from './lib/bound-method-snapshots.mjs'
import { DEFAULT_MIN_FREE_BYTES, diskSpaceSnapshot } from './lib/podcast-disk-space.mjs'
import { parseModelUsage, readModelLogSlice } from './lib/model-usage.mjs'
import { loadVerifiedProcessTerminal, resolveResearchMainlineEntry } from './lib/friday-selection-authority.mjs'
import { fridayRoleQaBindingSha, fridaySourceBindingSha, effectiveCardPolicyRef, cardMainlineIndexProjection, cardMainlineIndexSha } from './lib/friday-source-bindings.mjs'
import { boundMethodRolesFor } from './lib/bound-method-roles.mjs'
import { validateAudienceBrief } from './lib/audience-tone-contract.mjs'
import { AUDIENCE_BRIEF_PROMOTION_SCHEMA } from './promote-audience-brief.mjs'
import { audienceBriefRevisionFiles, verifyAudienceBriefRevision } from './lib/audience-brief-revision.mjs'
import { resolveWednesdayMarketProjection } from './lib/wednesday-market-projection.mjs'
import { SECTOR_VERDICT_FORMAL_SINCE, SECTOR_VERDICT_OUTPUT_SINCE, formalSectorModes, sectorCardMode } from './lib/sector-card-mode.mjs'
import { DRAFT_ACCEPTANCE_SCHEMA, DRAFT_PROJECTION_SCHEMA, FIRST_GENERIC_RELEASE_EPISODE, RELEASE_RECEIPT } from './prepare-friday-release.mjs'
import { scopedCardRegistrySha, legacyPublishedCardRegistrySha, compatibleFridayBriefRegistrySha } from './lib/card-registry-source.mjs'
import { inspectResearchMainlinePreflight, verifiedMainlineForEpisode } from './lib/research-mainline-preflight.mjs'
import { processGroupAlive, runChild } from './lib/run-child.mjs'
import { probeReleaseProducerLock, scratchTempDir } from './lib/platform-runtime.mjs'
import { resolveWorkspaceRoot } from './lib/workspace-roots.mjs'
import { consumeCalendarSourceBindingLeaf, refreshCalendarSourceBinding } from './lib/calendar-source-binding.mjs'

export { processGroupAlive, runChild } from './lib/run-child.mjs'

let carouselEquivalenceApi = null
const CAROUSEL_PROTOCOL = 'friday-single-draft/v2'
const DEFAULT_ROOT = path.resolve(import.meta.dirname, '..')
const CLAUDE_MODEL_ENV = { CLAUDE_MODEL: 'claude-opus-5-5', CLAUDE_CODE_EFFORT_LEVEL: 'medium' }
const ROLES = ['weekly_scorecard', 'sector_board', 'friday_carousel', 'weekly_event_review', 'weekly_taiwan_watch']
const NON_CARD_ROLES = ['draft', 'title_and_description', 'research', 'rundown', 'market_pack', 'biaotai_scan', 'frozen_calls']
// Independent release invariant: a changed episode contract cannot silently
// shrink the card inventory and make a missing set look complete.
const CARD_ROLES_BY_SLOT = {
  wed: ['weekly_scorecard', 'sector_board'],
  fri: ['friday_carousel', 'weekly_taiwan_watch', 'weekly_event_review'],
}
const FIXED_CARD_ROLES_BY_SLOT = { wed: ['weekly_scorecard', 'sector_board'], fri: ['friday_carousel'] }
const CARD_GATES = ['check-card-source-alignment', 'check-card-process', 'check-visual-signoff', 'check-card-qa']
export const cardGatesFor = (slotType, episode) => slotType === 'fri' && episode >= 60
  ? [...CARD_GATES, 'check-forecast-contracts'] : [...CARD_GATES]
const ATTESTATION_STEPS = ['claude-release-attestation', 'codex-release-attestation']
const MAX_ATTESTATION_AUTO_LAUNCHES = 2
const MAX_MANUAL_DRAFT_CONFIRM_TOTAL_LAUNCHES = 4
const MODEL_STEPS = new Set(['claude-card-production', 'claude-card-review', 'codex-card-review', 'claude-final-review',
  'claude-manual-draft-confirm', 'codex-manual-draft-confirm', ...ATTESTATION_STEPS])
const AUTOMATIC_ROUNDS = 2
// Mechanical upstream inputs a role cannot be drawn without. The Friday scanner
// refuses to run before 20:00 on the air date, while this job starts at 15:00;
// EP58 spent both automatic rounds before the scan could exist.
const ROLE_INPUTS = { friday_carousel: ['biaotai-scan.json', 'selection-finalization.json'] }
// R061：EP61 定調是上游手寫來源；EP62 起由出卡者依已採用 draft.md 寫成圖卡產出，雙方一起簽。
const ROLE_LABELS = { friday_carousel: '下週族群表態', weekly_taiwan_watch: '每週台股大小事',
  weekly_event_review: '大小事後來呢', weekly_scorecard: '每週對帳單', sector_board: '本週族群榜' }
const isImage = p => isCardArtifactRel(p, { kind: 'image' })
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex')
const firstRepair = prior => ({ status: prior?.status ?? null, started_at: prior?.started_at ?? null,
  source_sha256_digest: prior?.source_sha256 ? digest(prior.source_sha256) : null, source_sha256: prior?.source_sha256 ?? null })
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(fridayArtifactFileForPath(file))).digest('hex')
const read = (file) => JSON.parse(fs.readFileSync(fridayArtifactFileForPath(file), 'utf8'))
// Later reviews, future policies and later cohorts do not change this card's
// issued roster. Bind all entries through this episode and its effective
// policy; changes to those historical inputs must still revoke the review.
const atomic = (file, value) => {
  const temporary = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`)
  fs.renameSync(temporary, file)
}
// The release lane can briefly publish finalization before its registration
// completes (and may roll it back). Never spend a model round on that window.
// Linux 以前直接回 false（fail-open）；現在兩個平台都做唯讀探測，看不清＝忙。
export function releaseProducerBusy(root, runner = spawnSync, platform = process.platform) {
  return probeReleaseProducerLock(root, { platform, runner }).state !== 'free'
}
export function cardModelUsage(text, label) {
  return parseModelUsage(text, ['codex-card-review', 'codex-release-attestation', 'codex-manual-draft-confirm'].includes(label) ? 'codex'
    : ['claude-card-production', 'claude-card-review', 'claude-final-review', 'claude-release-attestation', 'claude-manual-draft-confirm'].includes(label) ? 'claude' : '')
}
function pidAlive(pid) {
  try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
}
// Stale admission needs proof of death, not a failed liveness probe.
function pidGone(pid) {
  if (!Number.isInteger(pid) || pid <= 0 || pid > 0x7fffffff) return false
  try { process.kill(pid, 0); return false } catch (error) { return error.code === 'ESRCH' }
}
/**
 * Recover only a lock whose recorded owner is demonstrably gone.  An alive
 * owner (or malformed owner metadata) stays fail-closed; age is never used as
 * a lease and cannot steal a running worker.
 */
export function reconcileOrphanedCardRun({ podcastDir = DEFAULT_ROOT, episode, now = new Date(), isAlive = pidAlive } = {}) {
  if (!/^ep\d+$/.test(episode ?? '')) throw new Error('reconcile 需要明確 episode，例如 ep56')
  const jobDir = path.join(path.resolve(podcastDir), 'data/card-jobs', episode)
  const workerLock = path.join(jobDir, '.worker-lock')
  if (!fs.existsSync(workerLock)) return { episode, status: 'NOOP', reason: 'lock_absent' }
  if (fs.lstatSync(workerLock).isSymbolicLink() || !fs.lstatSync(workerLock).isDirectory()) throw Error('LOCK_INVALID：card worker lock 不是一般目錄')
  const ownerPath = path.join(workerLock, 'owner.json')
  let owner
  try { owner = read(ownerPath) } catch (error) { throw new Error(`LOCK_INVALID：${ownerPath} ${error.message}`) }
  if (!Number.isInteger(owner.pid) || owner.pid <= 0 || typeof owner.started_at !== 'string') {
    throw new Error(`LOCK_INVALID：${ownerPath} 缺少 pid/started_at`)
  }
  if (isAlive(owner.pid)) return { episode, status: 'WORKER_BUSY', owner }
  fs.rmSync(workerLock, { recursive: true, force: false })
  const statePath = path.join(jobDir, 'latest.json')
  let state = null
  if (fs.existsSync(statePath)) {
    state = read(statePath)
    if (state.status === 'RUNNING') {
      state = {
        ...state,
        status: 'REVIEW_REQUIRED',
        recovered_at: now.toISOString(),
        recovered_from: 'RUNNING',
        error: `card worker pid ${owner.pid} 已結束，未留下 terminal receipt；不得把殘留 RUNNING 當完成`
      }
      atomic(statePath, state)
    }
  }
  return { episode, status: 'RECOVERED', owner, state_status: state?.status ?? null }
}
function strings(value) {
  return typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []
}
function regular(root, relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.split(/[\\/]/).includes('..')) return false
  const file = path.join(root, relative)
  try {
    let target = root
    for (const part of relative.split(path.sep)) {
      target = path.join(target, part)
      if (fs.lstatSync(target).isSymbolicLink()) return false
    }
    const stat = fs.lstatSync(file)
    return stat.isFile() && stat.size > 0
  } catch { return false }
}
// Public cards need the episode's audience contract. The selected argument
// is already in the bound research pack; canonical thesis is adopted later by
// delivery and is forbidden during research-brief consumption.
// This is only a preflight, not a substitute for the full card-process gate.
// Do not retroactively tighten already-signed EP58 card receipts.
const present = (root, relative) => { try { fs.lstatSync(path.join(root, relative)); return true } catch { return false } }
// recording-binding bound_at is Taipei wall time without an offset ("2026-09-23 22:18:38").
const taipeiTime = value => typeof value !== 'string' ? NaN
  : /(?:[zZ]|[+-]\d\d:?\d\d)$/u.test(value) ? Date.parse(value) : Date.parse(`${value.replace(' ', 'T')}+08:00`)
function editorialCardInputIssues(root, ep) {
  if (Number(ep.slice(2)) < 59) return []
  const audience = `${ep}/audience-brief.json`
  const promotion = `${ep}/cowork/audience-brief-promotion.json`
  const correction = `${ep}/cowork/audience-brief-correction.json`
  const issues = []
  if (!regular(root, audience)) issues.push(audience)
  else {
    try {
      const brief = read(path.join(root, audience))
      const checked = validateAudienceBrief(brief, { expectedEpisode: Number(ep.slice(2)), podcastDir: root })
      if (!checked.ok || !brief.planned_outputs?.includes('carousel')) issues.push(audience)
    } catch { issues.push(audience) }
  }
  if (!regular(root, promotion)) issues.push(promotion)
  if (!issues.length) {
    try {
      const canonicalBytes = fs.readFileSync(fridayArtifactFileForPath(path.join(root, audience)))
      const receipt = read(path.join(root, promotion))
      const canonicalSha = sha(path.join(root, audience))
      // The original promotion stays the root of every later revision.
      const promotionIntact = receipt.schema_version === AUDIENCE_BRIEF_PROMOTION_SCHEMA
        && receipt.episode === ep
        && receipt.staged?.path === `${ep}/cowork/staged/audience-brief.json`
        && receipt.canonical?.path === audience && receipt.staged.sha256 === receipt.canonical.sha256
        && receipt.staged.bytes === receipt.canonical.bytes
        && receipt.producer?.lane === 'run-podcast-author-job'
        && ['research', 'writing'].includes(receipt.producer?.phase)
        && Number.isInteger(receipt.producer?.attempt)
        && receipt.gates?.recording_markers === 'absent'
        && receipt.gates?.research_brief_check?.before === 'PASS'
        && receipt.gates?.research_brief_check?.after === 'PASS'
        && !Number.isNaN(Date.parse(receipt.promoted_at))
      const valid = promotionIntact && receipt.canonical.sha256 === canonicalSha
        && receipt.canonical.bytes === canonicalBytes.length
      // A promoted brief is immutable evidence. If a material fact was wrong,
      // preserve its original receipt and accept only an explicit, source-bound
      // correction; never silently rewrite the promotion as if the model had
      // produced the corrected bytes.
      let corrected = false
      if (!valid && regular(root, correction)) {
        const fix = read(path.join(root, correction))
        const source = fix.source?.path
        const sourceFile = typeof source === 'string' ? path.resolve(root, source) : null
        const sourceInside = sourceFile && sourceFile.startsWith(`${root}${path.sep}`)
        let sourceValid = false
        if (sourceInside && regular(root, source) && sha(sourceFile) === fix.source.sha256) {
          const model = read(sourceFile)
          const sourceValues = ['bear', 'base', 'bull'].map(name => model.assumptions?.[name]?.september_revenue_bn)
          sourceValid = model.units?.money === 'TWD billion'
            && isDeepStrictEqual(sourceValues, fix.source.september_revenue_billion)
            && isDeepStrictEqual(sourceValues.map(value => value * 10), fix.source.september_revenue_yi)
        }
        // EP62+ (Pi B2): a unit correction cannot bound what else it changed; revisions go through delivery review.
        corrected = promotionIntact && Number(ep.slice(2)) <= 61 && fix.schema_version === 'audience-brief-correction/v1'
          && fix.episode === ep && fix.reason_code === 'SOURCE_UNIT_CONVERSION_ERROR'
          && fix.original_promotion_sha256 === sha(path.join(root, promotion))
          && fix.original_canonical_sha256 === receipt.canonical?.sha256
          && receipt.staged?.sha256 === fix.original_canonical_sha256
          && fix.corrected_canonical_sha256 === canonicalSha
          && fix.corrected_bytes === canonicalBytes.length
          && sha(path.join(root, ep, 'cowork/staged/audience-brief.json')) === canonicalSha
          && sourceValid && !Number.isNaN(Date.parse(fix.corrected_at))
          && fix.corrected_by === 'codex'
      }
      // A delivery-review revision counts only through the receipt delivery wrote
      // at adoption time (lib/audience-brief-revision.mjs); never an after-the-fact proof.
      const airDate = read(path.join(root, 'episode-registry.json')).episodes?.[ep]?.air_date
      const revision = !valid && !corrected && promotionIntact ? verifyAudienceBriefRevision(root, ep, { airDate }) : null
      if (!valid && !corrected && !revision?.ok) issues.push(`${promotion}（與升格當版 canonical bytes 不符，且無有效更正收據）`)
      else {
        const applicableAt = Date.parse(corrected ? read(path.join(root, correction)).corrected_at
          : revision?.ok ? revision.recordedAt : receipt.promoted_at)
        // Either stop marker means recorded; one whose time cannot be read is not "before recording".
        for (const [name, timeOf] of [['cowork/recording-completed.json', marker => Date.parse(marker.observed_at)],
          ['recording-binding.json', marker => taipeiTime(marker.bound_at)]]) {
          if (!present(root, `${ep}/${name}`)) continue
          let recordedAt = NaN
          try { recordedAt = timeOf(read(path.join(root, ep, name))) } catch {}
          if (Number.isNaN(recordedAt)) issues.push(`${ep}/${name}（錄音時間無法解析）`)
          else if (applicableAt > recordedAt) issues.push(`${promotion}（錄音完成後才升格）`)
        }
      }
    } catch { issues.push(`${promotion}（無法複核）`) }
  }
  // EP61: a root verdict that is unsafe or no longer matches the script it binds cannot feed the card.
  // From EP62 the verdict is a card output; a stale one is a missing card, not a waiting input.
  const verdict = `${ep}/card-verdict.json`
  if (Number(ep.slice(2)) >= SECTOR_VERDICT_FORMAL_SINCE && Number(ep.slice(2)) < SECTOR_VERDICT_OUTPUT_SINCE && present(root, verdict)) {
    let ok = regular(root, verdict)
    if (ok) {
      try {
        const script = read(path.join(root, verdict)).sources?.script
        ok = typeof script?.path === 'string' && script.path.startsWith(`${ep}/`) && regular(root, script.path)
          && sha(path.join(root, script.path)) === script.sha256
      } catch { ok = false }
    }
    if (!ok) issues.push(`${verdict}（不是本集安全一般檔，或綁的稿不存在／不符）`)
  }
  return issues
}
function recordedBeforeCardInput(root, ep) {
  // Any stop marker counts, even a malformed one; it is never "not recorded yet".
  return ['recording-binding.json', 'cowork/recording-completed.json']
    .some(name => present(root, `${ep}/${name}`))
}
function missingResearchCardInput(root, ep) {
  if (Number(ep.slice(2)) >= 59 && recordedBeforeCardInput(root, ep)) {
    return { status: 'REPAIR_REQUIRED', reason: 'recorded_without_current_research_pack', model_calls: 0,
      waiting_inputs: [{ role: 'episode_research', label: '當集研究判讀', missing: [`${ep}/cowork/staged/research-pack.md`] }],
      next_action: '本集已錄音但缺當集研究判讀；不得用前集或卡片模型補成錄前研究。先核對已錄內容與來源，再另行裁定卡片補件。' }
  }
  return { status: 'WAITING_RESEARCH', model_calls: 0 }
}
function editorialCardInputStatus(root, ep, issues) {
  if (recordedBeforeCardInput(root, ep)) {
    return { status: 'REPAIR_REQUIRED', reason: 'recorded_without_prewrite_audience_brief', model_calls: 0,
      waiting_inputs: [{ role: 'episode_editorial', label: '當集受眾簡報', missing: issues }],
      next_action: '本集已錄音，缺錄前主筆升格的受眾簡報；不得事後補寫冒充錄前企劃，也不叫圖卡模型。須另行核定錄後卡片投影與來源標示。' }
  }
  return { status: 'WAITING_CARD_INPUT', model_calls: 0,
    waiting_inputs: [{ role: 'episode_editorial', label: '當集受眾簡報', missing: issues }],
    next_action: '主筆先交當集受眾簡報；卡片不花模型輪次，也不拿前集或空白範本頂替。稿件／錄音另線續作。' }
}
// File presence alone is not a finalized Friday selection. The card worker
// must not buy a model round against a marker left behind by a rolled-back or
// subsequently corrected scan (EP58 did exactly that).
export function fridayFinalizationInputError(root, episode) {
  const dir = path.join(root, episode)
  const names = ['biaotai-scan.json', 'selection-preflight.json', 'selection-first-pass.json', 'selection-finalization.json']
  const missing = names.filter(name => !regular(dir, name))
  // Missing files are handled as scope-local waiting input below, so the
  // first round can still produce the other independent Friday card sets.
  if (missing.length) return null
  try {
    const marker = read(path.join(dir, 'selection-finalization.json'))
    if (marker.episode !== episode) return 'finalization episode 與本集不同'
    for (const [name, key] of [
      ['biaotai-scan.json', 'scan_sha256'],
      ['selection-preflight.json', 'receipt_sha256'],
      ['selection-first-pass.json', 'first_pass_sha256'],
    ]) {
      if (marker[key] !== sha(path.join(dir, name))) return `finalization ${key} 與 ${name} 實際 bytes 不同`
    }
    const scan = read(path.join(dir, 'biaotai-scan.json'))
    const receipt = read(path.join(dir, 'selection-preflight.json'))
    if (scan.selection_preflight?.gate !== 'PASS' || receipt.gate !== 'PASS'
      || !isDeepStrictEqual(scan.selection_preflight, receipt)) {
      return 'scan 與 receipt 的 PASS 內容不同'
    }
  } catch (error) { return `finalization 無法解析：${error.message}` }
  return null
}
// Bind actual bytes, not just declarations in a brief. Deliberately do not scan
// staged/: writing/title/self-review are a parallel lane, not card dependencies.
export function cardSourceSnapshot(root, ep) {
  const brief = read(path.join(root, ep, 'cowork/brief.research.json'))
  const indexPath = path.join(root, 'data/strategy-evaluation/research-mainline-shadow-index.json')
  let issuedCurrentCohort = false
  if (Number(ep.slice(2)) >= 60 && regular(root, 'data/strategy-evaluation/research-mainline-shadow-index.json')) {
    const entry = resolveResearchMainlineEntry({ episode: ep, index: read(indexPath) })
    const issuance = `${ep}/research-mainline-shadow-issuance.json`
    issuedCurrentCohort = entry?.issuance_ref?.path === issuance && regular(root, issuance)
      && sha(path.join(root, issuance)) === entry.issuance_ref.sha256
  }
  const declared = [...(brief.required_inputs ?? []), ...(brief.optional_inputs ?? []).filter(x => x.consumable === true)]
  const frozenMethods = Number(ep.slice(2)) >= 58 && hasBoundSourceFreeze({ podcastDir: root, episode: ep })
    ? readActiveBoundMethodSnapshots({ podcastDir: root, episode: ep }).inputs : null
  const frozenRoles = new Set((frozenMethods ?? []).map(input => input.role))
  if (resolveFridayCardLifecycle(root, ep).owner && declared.some(input => /(?:^|\/)(?:draft\.md|broadcast-script\.md|title-and-description\.md)$/u.test(input.path ?? ''))) throw Error('RESEARCH_CARD_SCRIPT_DEPENDENCY')
  const files = new Set(declared.filter(input => !frozenRoles.has(input.role)).map(input => input.path))
  for (const method of frozenMethods ?? []) files.add(method.snapshot_path)
  for (const name of ['cowork/source-freeze.json', 'cowork/brief.research.json', 'cowork/staged/research-pack.md',
    'market-pack.json', 'recording-market-pack.json', 'sector-board.json', 'editorial-intake.preclose.json',
    'editorial-intake.late-start.json', 'editorial-intake.postclose-delta.json',
    'research-mainline-shadow-issuance.json', 'research-mainline-shadow-settlement.json', 'biaotai-scan.json', 'selection-finalization.json',
    'selection-source-correction.json', 'superseded/selection-finalization-g1.json',
    'superseded/selection-preflight-g1.json', 'superseded/selection-first-pass-g1.json.gz',
    'frozen-calls.json', ...(ep === 'ep64' ? ['reviewed-evaluation-disposition.json'] : []), 'definition-lock.json', 'scoring-population.json',
    'verdicts.computed.json', 'reveal-adjudication.json']) {
    // The same cohort's future outcome is not an input to its already-issued
    // prediction card. A procedural MISSED card has no issuance and continues
    // to bind the exact settlement bytes.
    if (name === 'research-mainline-shadow-settlement.json' && issuedCurrentCohort) continue
    files.add(`${ep}/${name}`)
  }
  // Older signed source maps already included thesis, including a null value.
  // New cards do not bind a file delivery may legally adopt after card review.
  if (Number(ep.slice(2)) <= 58) files.add(`${ep}/editorial-thesis.md`)
  // EP58's already-signed card source contract cannot be retroactively
  // expanded. New cohorts must invalidate a card review when the editorial
  // audience brief changes.
  if (Number(ep.slice(2)) >= 59) {
    files.add(`${ep}/audience-brief.json`)
    files.add(`${ep}/cowork/audience-brief-promotion.json`)
    if (regular(root, `${ep}/cowork/audience-brief-correction.json`)) {
      files.add(`${ep}/cowork/audience-brief-correction.json`)
    }
    for (const file of audienceBriefRevisionFiles(root, ep)) files.add(file)
  }
  // EP61: the sector card's root verdict is an editorial input; changing it must void the card review.
  if (Number(ep.slice(2)) >= SECTOR_VERDICT_FORMAL_SINCE && Number(ep.slice(2)) < SECTOR_VERDICT_OUTPUT_SINCE && regular(root, `${ep}/card-verdict.json`)) {
    files.add(`${ep}/card-verdict.json`)
    // The verdict states the reviewed script's call; a script change must void the card review too.
    try {
      const script = read(path.join(root, ep, 'card-verdict.json')).sources?.script?.path
      if (typeof script === 'string' && script.startsWith(`${ep}/`) && !script.split('/').includes('..')) files.add(script)
    } catch {}
  }
  // New cohorts bind the inputs read by the forecast and QA gates. Existing
  // signed episodes retain their original source contract, not a retroactive
  // re-review caused solely by tightening the future gate.
  if (Number(ep.slice(2)) >= 60 && read(path.join(root, 'episode-registry.json')).episodes?.[ep]?.slot_type === 'fri') {
    const selectionDate = read(path.join(root, 'episode-registry.json')).episodes[ep].air_date
    files.add(`${ep}/research-mainline-trading-calendar-${selectionDate}.json`)
    for (const name of ['selection-preflight.json', 'selection-first-pass.json',
      'forecast-contracts.json', 'published-calls.json']) files.add(`${ep}/${name}`)
    const cardHtml = buildManifest(loadEpisodeContract({ podcastDir: root, episodeArg: ep }))
      .artifacts.friday_carousel?.source_html
    if (typeof cardHtml !== 'string' || !cardHtml.endsWith('.html')) {
      throw Error(`${ep} friday_carousel 缺固定 source_html`)
    }
    const cardDir = path.posix.dirname(cardHtml)
    files.add(`${ep}/${cardDir}/card-data.json`)
    files.add(`${ep}/${cardDir}/draft-roster-projection.json`)
    files.add(resolveFridayCardLifecycle(root, ep).receipt)
    if (ep === 'ep64' && regular(root, `data/card-jobs/${ep}/${RELEASE_RECEIPT}`)
      && fs.readFileSync(path.join(root, `data/card-jobs/${ep}/${RELEASE_RECEIPT}`), 'utf8').includes('\"REVISION_READY\"')
      && readActiveRepairRevision(root)) files.add(`${ep}/selection-validation-issuance.json`)
  }
  // Only the reviewed EP64 late-publication repair adds this source contract.
  // Older signed cohorts retain their original source identity.
  const reviewedCard=`${ep}/下週族群風向/card-data.json`
  if(ep==='ep64' && regular(root,reviewedCard) && read(path.join(root,reviewedCard)).reviewed_presentation) {
    const pinsPath='tools/lib/ep64-reviewed-historical-pins.json'
    const history=read(path.join(root,pinsPath))
    if(history.schema_version!=='ep64-reviewed-historical-pins-v1' || history.episode!=='EP64') throw Error('EP64 reviewed historical pins schema differs')
    files.add(pinsPath)
    for(const rel of [...Object.keys(history.files ?? {}),...Object.keys(history.registration_sources ?? {})]) files.add(rel)
  }
  // A review of unchanged pixels is stale if the authoritative roster or scoring
  // inputs changed. Bind the originals, not the renderer's own card-data copy.
  for (const p of [...(frozenMethods ? [] : ['card-format-system.md']),
    'data/strategy-evaluation/research-mainline-shadow-policy-v1.json',
    'data/strategy-evaluation/research-mainline-shadow-index.json']) files.add(p)
  const definition = regular(root, `${ep}/definition-lock.json`)
    ? read(path.join(root, ep, 'definition-lock.json')) : null
  for (const key of ['source_contract_snapshot', 'source_published_snapshot']) {
    const p = definition?.scoring_population?.[key]?.path
    if (typeof p === 'string') files.add(p)
  }
  // The reveal card may rest on an owner confirmation kept with the source
  // episode (EP58 card② uses ep56/publication-confirmations); bind both.
  const sourceEp = definition?.scoring_population?.source_published_snapshot?.path?.split('/')[0]
  for (const owner of new Set([ep, ...(/^ep\d+$/.test(sourceEp ?? '') ? [sourceEp] : [])])) {
    const confirmations = path.join(root, owner, 'publication-confirmations')
    if (fs.existsSync(confirmations) && fs.lstatSync(confirmations).isDirectory() && !fs.lstatSync(confirmations).isSymbolicLink()) {
      for (const name of fs.readdirSync(confirmations)) {
        if (name.endsWith('.json')) files.add(`${owner}/publication-confirmations/${name}`)
      }
    }
  }
  if (resolveFridayCardLifecycle(root, ep).owner) {
    files.add(`data/research-card-inputs/${ep}/verified.json`)
    files.add(`data/card-jobs/${ep}/latest.json`)
    for (const name of ['recording-market-pack.json', 'sector-board.json']) files.delete(`${ep}/${name}`)
  }
  return Object.fromEntries([...files].sort().map(p => [p, regular(root, p)
    ? p === 'data/strategy-evaluation/research-mainline-shadow-index.json'
      ? cardMainlineIndexSha(path.join(root, p), root, ep)
      : p === 'episode-registry.json' && Number(ep.slice(2)) >= 59
        ? scopedCardRegistrySha(path.join(root, p), ep)
      : sha(path.join(root, p))
    : null]))
}
// EP58's source receipt predates the episode-scoped registry projection. A
// later published status (or subsequent episode registration) cannot change
// its already-reviewed stock roster. Reconstruct the *exact* prior registry
// SHA and accept only that transition; any other source byte drift stays red.
function reviewedCardSourceSnapshot(root, ep, prior) {
  const current = cardSourceSnapshot(root, ep)
  const signed = prior?.source_sha256
  if (Number(ep.slice(2)) !== 58 || !signed || !signed['episode-registry.json']
    || current['episode-registry.json'] === signed['episode-registry.json']) return current
  const compatible = legacyPublishedCardRegistrySha(path.join(root, 'episode-registry.json'), ep,
    signed['episode-registry.json'])
  if (!compatible) return current
  return { ...current, 'episode-registry.json': compatible }
}
// The ordinary research checker reconstructs a *current* brief. After Friday
// release, an already-consumed brief can legitimately differ from that current
// projection. Verify its frozen receipts directly instead: method originals
// are represented by exact episode snapshots; every other research input must
// still match the bound bytes. The selection-validation report is the sole
// post-release mutable projection and is checked as a current, same-episode
// report before the reviewers sign the full card source digest.
async function verifyBoundCardResearchInputs(root, ep, verifyReport = null) {
  const manifest = readActiveBoundMethodSnapshots({ podcastDir: root, episode: ep })
  const methodRoles = new Set(manifest.inputs.map(input => input.role))
  const brief = read(path.join(root, ep, 'cowork/brief.research.json'))
  if (brief.episode !== ep || brief.phase !== 'research' || !Array.isArray(brief.required_inputs)) {
    throw Error('已綁 research brief 結構不符')
  }
  const roles = new Set()
  const mutable = []
  let verified = 0
  for (const input of brief.required_inputs) {
    if (!input || typeof input.role !== 'string' || roles.has(input.role)) throw Error('已綁 research brief role 缺失或重複')
    roles.add(input.role)
    if (methodRoles.has(input.role)) continue
    if (boundMethodRolesFor(ep).includes(input.role)) throw Error(`方法快照缺 role=${input.role}`)
    if (!regular(root, input.path)) throw Error(`已綁來源缺件或非安全檔 role=${input.role} path=${input.path}`)
    const file = path.join(root, input.path)
    const bytes = fs.readFileSync(fridayArtifactFileForPath(file))
    const actual = crypto.createHash('sha256').update(bytes).digest('hex')
    if (bytes.length === input.bytes && actual === input.sha256) { verified++; continue }
    if (input.role === 'episode_registry' && input.path === 'episode-registry.json'
      && (legacyPublishedCardRegistrySha(file, ep, input.sha256)
        || compatibleFridayBriefRegistrySha(file, ep, input.sha256, input.bytes))) { verified++; continue }
    if (input.role !== 'selection_validation_report' || input.path !== `${ep}/selection-validation-report.json`) {
      throw Error(`已綁來源漂移 role=${input.role} path=${input.path}`)
    }
    let report
    try { report = JSON.parse(bytes.toString('utf8')) } catch { throw Error('後續結算報告無法解析') }
    if (report.schema_version !== 'selection-validation-report/v1' || report.episode !== ep) {
      throw Error('後續結算報告集號或 schema 不符')
    }
    let verify = verifyReport
    if (!verify) {
      try { verify = (await import('./selection-validation.mjs')).verifySelectionValidationReport }
      catch (error) { throw Error(`結算驗證工具不可用：${error.message}`) }
    }
    try { verify({ podcastDir: root, episodeArg: ep }) }
    catch (error) { throw Error(`後續結算報告與現有原料重算不符：${error.message}`) }
    mutable.push({ role: input.role, path: input.path, bound_sha256: input.sha256, current_sha256: actual,
      current_source_replay: 'PASS' })
  }
  return { verified_non_method_inputs: verified, verified_method_inputs: methodRoles.size, postrelease_mutable_inputs: mutable }
}
export function sectorVerdictInstruction(ep, label) {
  return `本週族群榜要有本集定調（R061）：先讀已採用的 ${ep}/draft.md 第一段族群榜口播，寫 ${ep}/card-verdict.json：{"schema_version":"sector-card-verdict/v1","episode":"${label}","verdict_char":"單一漢字","verdict_line":"主持人原意，盡量用稿中原句","sources":{"canonical_ranking":{"path":"${ep}/sector-board.json","sha256":"當版 SHA"},"script":{"path":"${ep}/draft.md","sha256":"當版 SHA"}}}，再用 gen-sector-card.mjs 出卡。不得新增稿中沒有的族群判斷；稿裡沒有族群榜定調就留缺口、不出正式族群榜，資料模式只算草稿。`
}
// The verdict must follow the current adopted script and board; a stale one sends the card back to the producer.
function sectorVerdictIssue(epDir, ep) {
  if (!regular(epDir, 'card-verdict.json')) return '缺本集定調，或不是本集一般檔'
  try {
    const verdict = read(path.join(epDir, 'card-verdict.json'))
    const draft = regular(epDir, 'draft.md') ? sha(path.join(epDir, 'draft.md')) : null
    const board = regular(epDir, 'sector-board.json') ? sha(path.join(epDir, 'sector-board.json')) : null
    if (verdict.schema_version !== 'sector-card-verdict/v1' || verdict.episode !== `EP${ep.slice(2)}`) return 'schema／集數不符'
    if (verdict.sources?.script?.path !== `${ep}/draft.md` || !draft || verdict.sources.script.sha256 !== draft) return '沒綁當版已採用 draft.md'
    if (verdict.sources?.canonical_ranking?.path !== `${ep}/sector-board.json` || !board || verdict.sources.canonical_ranking.sha256 !== board) return '沒綁當版 sector-board.json'
    if (!/^\p{Script=Han}$/u.test(String(verdict.verdict_char ?? '').trim()) || !String(verdict.verdict_line ?? '').trim()) return '定調字要是單一漢字、定調句不得空白'
  } catch { return '無法解析' }
  return null
}
const sectorCardHtml = image => image.replace(/\.(?:png|jpe?g)$/iu, '.html')
function sectorFormalIssues(epDir, ep, paths) {
  const number = Number(ep.slice(2))
  if (number < SECTOR_VERDICT_FORMAL_SINCE) return []
  const issues = [], modes = []
  for (const image of paths.filter(isImage)) {
    const html = sectorCardHtml(image)
    const { mode, issue } = regular(epDir, html) ? sectorCardMode(fs.readFileSync(fridayArtifactFileForPath(path.join(epDir, html)), 'utf8'), `EP${ep.slice(2)}`)
      : { mode: null, issue: '缺同名 HTML' }
    if (!formalSectorModes(number).includes(mode)) issues.push(`${html}（${issue ?? `${mode} 模式`}：資料模式只能當草稿，族群榜正式卡要有綁稿的本集定調）`)
    modes.push(mode)
  }
  if (number >= SECTOR_VERDICT_OUTPUT_SINCE && modes.includes('episode-verdict')) {
    const problem = sectorVerdictIssue(epDir, ep)
    if (problem) issues.push(`card-verdict.json（${problem}）`)
  }
  return issues
}
export function inspectCardSets(root, contract) {
  if (hasFridayCopy(root, contract.episodeArg)) resolveFridayCopy({ podcastDir: root, episodeArg: contract.episodeArg })
  const epDir = path.join(root, contract.episodeArg)
  const manifest = regular(epDir, 'deliverables.json') ? read(path.join(epDir, 'deliverables.json')) : null
  const roles = contract.type.required_artifact_roles.filter(role => !NON_CARD_ROLES.includes(role))
  if (!roles.length || roles.some(role => !ROLES.includes(role))) throw new Error('UNKNOWN_OR_EMPTY_CARD_ROLES：先更新圖卡 consumer，不可縮小交付母體')
  if (Number(contract.episodeArg.slice(2)) >= 55) {
    const baseline = CARD_ROLES_BY_SLOT[contract.slotType]
    if (!baseline || !isDeepStrictEqual([...roles].sort(), [...baseline].sort())) {
      throw new Error(`CARD_ROLE_CONTRACT_DRIFT：${contract.slotType} 預期 ${baseline?.join('、') ?? '未知時段'}，實際 ${roles.join('、')}；交付角色與獨立底線不符（多或少）`)
    }
    for (const role of FIXED_CARD_ROLES_BY_SLOT[contract.slotType]) {
      if (!Object.hasOwn(contract.type.manifest_artifacts, role)
        || Object.hasOwn(contract.type.dynamic_manifest_artifacts, role)) {
        throw new Error(`CARD_ROLE_CONTRACT_DRIFT：${role} 必須維持固定路徑，不能改由 deliverables.json 自行指定`)
      }
    }
  }
  const canonical = buildManifest(contract).artifacts
  const declared = new Map(roles.map(role => {
    // A role with fixed paths in the episode contract counts only a manifest
    // entry the contract itself accepts (Wednesday {window_end} included);
    // editing deliverables.json cannot redefine which images make it present.
    const fixed = Object.hasOwn(contract.type.manifest_artifacts, role) ? canonical[role] : null
    const value = manifest?.artifacts?.[role]
    const conforms = fixed === null || staticManifestDescriptorMatches(value, fixed)
    const concrete = fixed !== null && !strings(fixed).some(p => p.includes('{'))
    const descriptor = conforms ? value : concrete ? fixed : undefined
    return [role, { conforms, paths: strings(descriptor).filter(p => isCardArtifactRel(p, { kind: 'html' }) || isCardArtifactRel(p, { kind: 'image' })) }]
  }))
  const owners = new Map()
  for (const [role, { paths }] of declared) for (const p of new Set(paths)) owners.set(p, [...(owners.get(p) ?? []), role])
  return roles.map(role => {
    const { conforms, paths } = declared.get(role)
    const uniquePaths = [...new Set(paths)]
    const requiredCount = ['weekly_scorecard', 'sector_board'].includes(role) ? 1 : 4
    const missing = uniquePaths.filter(p => !regular(epDir, p))
    if (!paths.length) missing.push(`deliverables.json#artifacts.${role}（未宣告任何卡面檔）`)
    if (!conforms) missing.push(`deliverables.json#artifacts.${role}（與 episode contract 固定路徑不符）`)
    if (uniquePaths.length !== paths.length) missing.push(`deliverables.json#artifacts.${role}（同組卡面重複宣告）`)
    for (const p of uniquePaths) if (owners.get(p).length > 1) missing.push(`${p}（同一檔被 ${owners.get(p).join('、')} 重複宣告）`)
    const images = uniquePaths.filter(p => isImage(p) && regular(epDir, p)).length
    if (role === 'sector_board') missing.push(...sectorFormalIssues(epDir, contract.episodeArg, uniquePaths))
    const requiredInputs = role === 'friday_carousel' && Number(contract.episodeArg.slice(2)) >= 58
      ? ['biaotai-scan.json', 'selection-preflight.json', 'selection-first-pass.json', 'selection-finalization.json']
      : role === 'sector_board' && Number(contract.episodeArg.slice(2)) >= SECTOR_VERDICT_OUTPUT_SINCE ? ['draft.md']
      : ROLE_INPUTS[role] ?? []
    const inputMissing = requiredInputs.filter(p => !regular(epDir, p))
    if (role === 'friday_carousel' && Number(contract.episodeArg.slice(2)) >= 58
      && !regular(epDir, 'research-mainline-shadow-issuance.json')
      && !regular(epDir, 'research-mainline-shadow-settlement.json')) {
      inputMissing.push('research-mainline-shadow-issuance.json／research-mainline-shadow-settlement.json（二擇一正式核對）')
    }
    const modernSourceReady = role !== 'friday_carousel' || Number(contract.episodeArg.slice(2)) < 58 || inputMissing.length === 0
    return { role, label: ROLE_LABELS[role], status: images >= requiredCount && missing.length === 0 && modernSourceReady ? 'PRESENT_UNVERIFIED' : 'MISSING',
      status_scope: 'inventory_only; episode-level verification is the outer status',
      images, required_images: requiredCount, missing, ...(inputMissing.length ? { input_missing: inputMissing } : {}) }
  })
}
function snapshot(root, episode, researchOnly = false) {
  const files = ['draft.md', 'research.md', 'title-and-description.md', 'cowork/staged/broadcast-script.md', 'cowork/staged/title-and-description.md', 'cowork/staged/cowork-self-review.md', 'cowork/author-transaction.json', 'cowork/inbox-transaction.json', 'cowork/recording-completed.json', 'recording-binding.json', 'market-pack.json', 'recording-market-pack.json', 'sector-board.json',
    'frozen-calls.json', 'published-calls.json', 'research-mainline-shadow-issuance.json', 'research-mainline-shadow-settlement.json',
    'editorial-intake.preclose.json', 'editorial-intake.postclose-delta.json',
    'cowork/brief.research.json', 'cowork/staged/research-pack.md',
    ...(Number(episode.slice(2)) >= 59 ? ['editorial-thesis.md', 'audience-brief.json'] : []),
    ...(Number(episode.slice(2)) >= FIRST_GENERIC_RELEASE_EPISODE ? ['forecast-contracts.json'] : [])]
  // The independent role never consumes or writes manuscripts. Their owner can
  // legitimately adopt a new version while models work; recording stop facts
  // and every research/canonical source remain protected in both lanes.
  const manuscriptOutputs = new Set(['draft.md','research.md','title-and-description.md',
    'cowork/staged/broadcast-script.md','cowork/staged/title-and-description.md','cowork/staged/cowork-self-review.md',
    'cowork/author-transaction.json','cowork/inbox-transaction.json','recording-market-pack.json','sector-board.json'])
  return Object.fromEntries(files.filter(p=>!researchOnly||!manuscriptOutputs.has(p)).map(p => [p, regular(path.join(root, episode), p) ? sha(path.join(root, episode, p)) : null]))
}
export function fridayScopedQaHash(root,ep,role) {
 return fridayRoleQaBindingSha({episode:ep,name:`${ep}/card-qa.config.json`,role,bytes:fs.readFileSync(fridayArtifactFileForPath(path.join(root,ep,'card-qa.config.json')))})
}
function cardHashes(root, episode, roles) {
  const epDir = path.join(root, episode)
  if (!regular(epDir, 'deliverables.json')) return {}
  const manifest = read(path.join(epDir, 'deliverables.json'))
  const files = roles.flatMap(role => strings(manifest.artifacts?.[role])).filter(p => isCardArtifactRel(p, { kind: 'html' }) || isCardArtifactRel(p, { kind: 'image' }))
  // R061: the HTML whose root node decides the formal mode is signed with the image; from EP62
  // the sector verdict is the producer's output and both signers cover its bytes too.
  if (roles.includes('sector_board') && Number(episode.slice(2)) >= SECTOR_VERDICT_FORMAL_SINCE) {
    files.push(...strings(manifest.artifacts?.sector_board).filter(isImage).map(sectorCardHtml))
  }
  if (roles.includes('sector_board') && Number(episode.slice(2)) >= SECTOR_VERDICT_OUTPUT_SINCE) files.push('card-verdict.json')
  if (Number(episode.slice(2)) >= 59) {
    // QA configuration may be finalized while rendering. Bind it to the
    // reviewers' output subject, not the pre-render immutable source snapshot.
    files.push('card-qa.config.json')
    for (const role of roles) {
      const cardData = manifest.artifacts?.[role]?.card_data
      if (typeof cardData === 'string' && cardData.endsWith('.json')) files.push(cardData)
    }
  }
  const episodeRegistry=regular(root,'episode-registry.json')?read(path.join(root,'episode-registry.json')).episodes?.[episode]:null
  if(episodeRegistry?.slot_type==='fri'&&episodeRegistry.air_date>='2026-10-23') {
    for(const role of roles.filter(role=>['weekly_taiwan_watch','weekly_event_review'].includes(role))) {
      const descriptor=manifest.artifacts?.[role]
      files.push(...strings(descriptor).filter(p=>/\.json$/u.test(p)))
      const scope=Object.values(descriptor??{}).find(p=>typeof p==='string'&&p.endsWith('/card-data.json'))
      if(scope)files.push(`${path.posix.dirname(scope)}/source-map.json`)
    }
  }
  return Object.fromEntries([...new Set(files)].sort().filter(p => regular(epDir, p)).map(p => [p, roles.length===1 && episodeRegistry?.slot_type==='fri' && episodeRegistry.air_date>='2026-10-23' && FRIDAY_CARD_ROLES.includes(roles[0]) && p==='card-qa.config.json' ? fridayScopedQaHash(root,episode,roles[0]) : roles.length===1 && roles[0]===RESEARCH_CARD_ROLE && p==='card-qa.config.json' ? importedResearchHash(root,episode,`${episode}/${p}`) ?? sha(path.join(epDir,p)) : sha(path.join(epDir,p))]))
}
export function fridayCardOutputHashes(root,ep,role) {
 if(!FRIDAY_CARD_ROLES.includes(role))throw Error('FRIDAY_CARD_ROLE_INVALID')
 return cardHashes(root,ep,[role])
}
export function cardSubject(root, ep, roles = resolveFridayCardLifecycle(root, ep).owner ? [RESEARCH_CARD_ROLE] : ROLES) { return digest(cardHashes(root, ep, roles)) }
function sourceBoundReview(ep) { return Number(ep.slice(2)) >= 58 }
function signedReview(file, subject, sourceDigest = null, requireSource = false) {
  if (!fs.existsSync(file)) return false
  const text = fs.readFileSync(fridayArtifactFileForPath(file), 'utf8')
  const verdicts = [...text.matchAll(/^CARD_REVIEW_VERDICT:\s*(\S+)\s*$/gmu)]
  const subjects = [...text.matchAll(/^CARD_SUBJECT_SHA256:\s*([a-f0-9]{64})\s*$/gmu)]
  const sources = [...text.matchAll(/^CARD_SOURCE_SHA256:\s*([a-f0-9]{64})\s*$/gmu)]
  return verdicts.length === 1 && verdicts[0][1] === 'ACCEPT' && subjects.length === 1 && subjects[0][1] === subject
    && (!requireSource || (sources.length === 1 && sources[0][1] === sourceDigest))
}
// EP60+ Friday cards are reviewed twice: first as a draft (before anything
// canonical exists, so a rejected round can be redrawn), then as read-only
// attestations of the promoted bytes. Friday subjects do not bind card-data
// or the draft projection, so the draft signature carries one more line.
const releaseLaneFor = contract => contract.slotType === 'fri' && contract.episode >= FIRST_GENERIC_RELEASE_EPISODE
function fridayCardDir(root, ep) {
  const html = buildManifest(loadEpisodeContract({ podcastDir: root, episodeArg: ep })).artifacts.friday_carousel?.source_html
  if (typeof html !== 'string' || !html.endsWith('.html')) throw Error(`${ep} friday_carousel 缺固定 source_html`)
  return `${ep}/${path.posix.dirname(html)}`
}
// The two additional raw inputs are sealed before the first human review.
export function fridayCarouselReviewSourceSnapshot(root, ep) {
  const directory = resolveFridayCardLifecycle(root, ep).directory
  const names = [`${directory}/equivalence-source-baseline.json`, `${fridayCardDir(root, ep)}/render-qa.json`, `${ep}/cowork/method-snapshots/manifest.json`]
  return {...cardSourceSnapshot(root, ep), ...Object.fromEntries(names.map(name => [name, regular(root,name) ? sha(path.join(root,name)) : null]))}
}
// Read actual fixed namespaces. A caller's empty history is never admission.
export function fridayCarouselPaidHistory(root, ep) {
  const found = new Set()
  const directories = [`data/card-jobs/${ep}`, `data/research-card-jobs/${ep}`, fullCardDirectory(ep), `${ep}/reviews`]
  const walk = relative => {
    if (!fs.existsSync(path.join(root,relative))) return
    for (const entry of fs.readdirSync(path.join(root,relative),{withFileTypes:true})) {
      const name = `${relative}/${entry.name}`
      if (entry.isSymbolicLink()) { found.add(name); continue }
      if (entry.isDirectory()) { if(entry.name!=='.worker-lock')walk(name); continue }
      if (entry.name==='latest.json') {
        try { const value=read(path.join(root,name))
          if(!Array.isArray(value.model_usage_history) || (value.attempts??0)>0 || value.pending_model_launch || value.active_child || value.model_usage_history_incomplete
            || (value.model_usage_history??[]).some(x=>x.usage_status!=='not_started')
            || value.draft_acceptance || value.review_paths?.length || value.draft_review_paths?.length)found.add(name)
        } catch {found.add(name)}
      } else if (relative.startsWith(`${ep}/reviews`) || /(?:review|attest|acceptance|attempt-\d+|release-receipt|promotion|launcher)/u.test(entry.name)) found.add(name)
    }
  }
  for(const directory of directories)walk(directory)
  for(const name of ['frozen-calls.json','forecast-contracts.json','published-calls.json',RELEASE_RECEIPT])if(regular(root,`${ep}/${name}`))found.add(`${ep}/${name}`)
  return [...found].sort()
}
function carouselProtocolCurrent(root,ep,state) {
  if(state?.review_protocol!==CAROUSEL_PROTOCOL || !carouselEquivalenceApi
    || !['CARDS_VERIFIED','RESEARCH_CARD_SCOPE_VERIFIED'].includes(state.status))return false
  const completedAt=new Date(state.finished_at)
  if(!Number.isFinite(completedAt.getTime()))return false
  try {if(!fridayCardsWindow({airDate:loadEpisodeContract({podcastDir:root,episodeArg:ep}).registry.air_date,now:completedAt}).canProduce)return false}catch{return false}
  try {
    carouselEquivalenceApi.verifyFridayReleaseEquivalence({root,episodeArg:ep,phase:'complete'})
    const input=read(path.join(root,resolveFridayCardLifecycle(root,ep).directory,'equivalence-input.json'))
    return isDeepStrictEqual(input.reviews.map(x=>x.path),state.review_paths)
      && state.draft_acceptance===input.acceptance_ref.path
  } catch {return false}
}
export function draftProjectionBinding(root, ep) {
  const dir = fridayCardDir(root, ep)
  return Object.fromEntries([`${dir}/card-data.json`, `${dir}/draft-roster-projection.json`].sort()
    .map(p => [p, regular(root, p) ? sha(path.join(root, p)) : null]))
}
export function draftProjectionDigest(root, ep) { return digest(draftProjectionBinding(root, ep)) }
function signedDraft(file, subject, sourceDigest, projectionDigest) {
  if (!signedReview(file, subject, sourceDigest, true)) return false
  const lines = [...fs.readFileSync(fridayArtifactFileForPath(file), 'utf8').matchAll(/^CARD_DRAFT_PROJECTION_SHA256:\s*([a-f0-9]{64})\s*$/gmu)]
  return lines.length === 1 && lines[0][1] === projectionDigest
}
// Post-promotion re-attestation: each attestation also signs the re-bound
// process receipt scope and the named source scope transition subject.
const singleLine = (text, key) => {
  const found = [...text.matchAll(new RegExp(`^${key}:\\s*(\\S+)\\s*$`, 'gmu'))]
  return found.length === 1 ? found[0][1] : null
}
const canonicalValue = value => Array.isArray(value) ? value.map(canonicalValue)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalValue(value[key])])) : value
function releaseProcessDigest(root, ep, scope) {
  const entry = read(path.join(root, ep, 'card-process-receipt.json')).reviews?.find(review => review.scope === scope)
  if (!entry?.release_transition) throw Error(`${scope} 製程收據沒有 release_transition`)
  return crypto.createHash('sha256').update(JSON.stringify(canonicalValue(entry))).digest('hex')
}
function releaseAttested(file, label, { subject, sourceDigest, processDigest, scopeSubject, nonce }) {
  if (!signedReview(file, subject, sourceDigest, true)) return false
  const text = fs.readFileSync(fridayArtifactFileForPath(file), 'utf8')
  const reviewer = singleLine(text, 'REVIEWER')?.toLowerCase()
  const scoped = singleLine(text, 'REVIEW_SUBJECT_SHA256')
  return singleLine(text, 'CARD_PROCESS_RELEASE_SHA256') === processDigest && singleLine(text, 'SCOPE_EXTENSION_REVIEW') === 'v1'
    && singleLine(text, 'DECISION') === 'PASS' && reviewer === (label.startsWith('claude') ? 'claude' : 'codex')
    && singleLine(text, 'CARD_REVIEW_RUN_NONCE') === nonce
    && /^[a-f0-9]{64}$/u.test(scoped ?? '') && (scopeSubject === null || scoped === scopeSubject)
}
// The named source transition already recorded these two attestations.
function releaseSourceTransitioned(root, ep, evidenceRels) {
  const file = path.join(root, ep, 'card-render-receipt.json')
  if (!regular(root, path.relative(root, file))) return false
  return (read(file).audit_history ?? []).some(last => last?.action === 'scope_extension'
    && isDeepStrictEqual((last.review_evidence ?? []).map(item => item.rel).sort(), [...evidenceRels].sort()))
}
function releaseStage(root, ep) {
  const file = path.join(root, resolveFridayCardLifecycle(root, ep).receipt)
  if (!regular(root, path.relative(root, file))) return null
  const lines = fs.readFileSync(fridayArtifactFileForPath(file), 'utf8').split('\n').filter(Boolean)
  const stage = lines.length ? JSON.parse(lines.at(-1)).stage ?? null : null
  if (ep === 'ep64' && stage === 'REVISION_READY') { readActiveRepairRevision(root); return null }
  return stage
}
// Every EP60+ Friday verified exit must itself prove the release finished:
// canonical FROZEN by the producer and the named source transition recorded
// on exactly these two read-only attestations. Manual draft signatures, or a
// receipt written before promotion, never stand in for them; the external
// gates are a second line, not the only one.
export function releaseCompleted(root, ep, reviewPaths) {
  const directory=resolveFridayCardLifecycle(root,ep).directory
  if(regular(root,`${resolveFridayCardGeneration(root,ep,RESEARCH_CARD_ROLE).ownerDirectory}/equivalence-mode.json`)) {
    try {const state=read(path.join(root,directory,'latest.json'));return isDeepStrictEqual(state.review_paths,reviewPaths)&&carouselProtocolCurrent(root,ep,state)}catch{return false}
  }
  if (hasFridayCopy(root, ep)) resolveFridayCopy({ podcastDir: root, episodeArg: ep })
  const rels = (reviewPaths ?? []).map(p => path.posix.relative(ep, p))
  return releaseStage(root, ep) === 'FROZEN' && rels.length === 2
    && rels.some(rel => /^reviews\/claude-release-attest-\d+\.md$/u.test(rel)
      || ep === 'ep64' && /^reviews\/claude-release-attest-\d+-repair-[a-f0-9]{64}\.md$/u.test(rel))
    && rels.some(rel => /^reviews\/codex-release-attest-\d+\.md$/u.test(rel)
      || ep === 'ep64' && /^reviews\/codex-release-attest-\d+-repair-[a-f0-9]{64}\.md$/u.test(rel))
    && releaseSourceTransitioned(root, ep, rels)
}
function releaseProvenanceSame(root, ep, state) {
  if(state?.review_protocol===CAROUSEL_PROTOCOL)return carouselProtocolCurrent(root,ep,state)
  if (resolveFridayCardLifecycle(root,ep).owner) {
    try {
      const lifecycle=resolveFridayCardLifecycle(root,ep)
      const preparing=fs.readFileSync(path.join(root,lifecycle.receipt),'utf8').trim().split('\n').map(line=>JSON.parse(line)).find(entry=>entry.stage==='PREPARING')
      const bound=preparing?.acceptance
      if (!bound || path.dirname(bound.path)!==lifecycle.directory || !regular(root,bound.path) || sha(path.join(root,bound.path))!==bound.sha256) return false
      const acceptance=read(path.join(root,bound.path))
      if (acceptance.lane!=='research-card'||acceptance.role!==RESEARCH_CARD_ROLE||acceptance.reviews?.length!==2) return false
      if (!acceptance.reviews.every(file=>{
        if(path.dirname(file)!==lifecycle.directory||!regular(root,file))return false
        const proof=acceptance.review_provenance?.[file],manual=path.basename(file).startsWith('manual-')
        const provider=path.basename(file).includes('claude')?'claude':'codex'
        const recorded=manual?state.manual_draft_confirm_provenance?.[provider]:state.draft_review_provenance?.[file]
        return proof?.launcher_code===0&&/^[a-f0-9]{32}$/u.test(proof.nonce??'')
          && isDeepStrictEqual(recorded,proof)&&sha(path.join(root,file))===proof.review_sha256
          && preparing.reviews?.[file]===proof.review_sha256
          && singleLine(fs.readFileSync(path.join(root,file),'utf8'),'CARD_REVIEW_RUN_NONCE')===proof.nonce
          && signedDraft(path.join(root,file),acceptance.subject,acceptance.source_digest,acceptance.draft_projection_digest)
      }))return false
    } catch {return false}
  }
  const proof = state?.release_attestation_provenance
  if (!proof || !Array.isArray(state?.review_paths) || state.review_paths.length !== 2) return false
  return ATTESTATION_STEPS.every(label => {
    const item = proof[label]
    if (!Number.isInteger(item?.round) || item.round < 0 || item.round > AUTOMATIC_ROUNDS) return false
    const repairSuffix = ep === 'ep64' && /^[a-f0-9]{64}$/u.test(state.reviewed_repair_id ?? '') ? `-repair-${state.reviewed_repair_id}` : ''
    const relative = `${ep}/reviews/${label.startsWith('claude') ? 'claude' : 'codex'}-release-attest-${item?.round}${repairSuffix}.md`
    return item?.launcher_code === 0 && /^[a-f0-9]{32}$/u.test(item.nonce ?? '')
      && state.review_paths.includes(relative) && regular(root, relative)
      && sha(path.join(root, relative)) === item.review_sha256
      && singleLine(fs.readFileSync(fridayArtifactFileForPath(path.join(root, relative)), 'utf8'), 'CARD_REVIEW_RUN_NONCE') === item.nonce
  })
}
// The fast --check deliberately does not rerun every gate. Bind the exact
// receipts those gates approved so an edited review or process receipt cannot
// keep an ALREADY_VERIFIED label merely because the PNG and source stayed put.
function releaseEvidenceHashes(root, ep, reviewPaths = [], role = null) {
  const proofDir=['weekly_taiwan_watch','weekly_event_review'].includes(role)?resolveFridayCardGeneration(root,ep,role).evidenceDirectory:role===RESEARCH_CARD_ROLE&&resolveFridayCardGeneration(root,ep,role).generation===2?resolveFridayCardGeneration(root,ep,role).evidenceDirectory:ep
  const extra=[]
  if(role&&regular(root,`${proofDir}/promotion-complete.json`)) {
    const proof=read(path.join(root,proofDir,'promotion-complete.json'))
    extra.push(`${proofDir}/promotion-complete.json`,`${proofDir}/promotion-plan.json`,`${proofDir}/candidate-launcher-ledger.json`,proof.candidate_manifest)
    for(const item of proof.review_proof?.reviews??[])extra.push(item.findings_path,item.launcher_path)
  }
  const paths = [...new Set([
    `${proofDir}/card-render-receipt.json`, `${proofDir}/card-process-receipt.json`,
    `${proofDir}/visual-signoff.json`, ...reviewPaths,...extra,
  ])].filter(x=>typeof x==='string').sort()
  return Object.fromEntries(paths.map(relative => [relative,
    regular(root, relative) ? (reviewPaths.some(p=>p.startsWith(`${fullCardDirectory(ep)}/`)) ? null : importedResearchHash(root,ep,relative)) ?? sha(path.join(root, relative)) : null]))
}
function companionProtocolCurrent(root, ep, state) {
  if(state?.review_protocol!=='friday-final-candidate/v1'||!['weekly_taiwan_watch','weekly_event_review'].includes(state.friday_scope_role))return false
  try {
    const {verifyFridayCompanionPromotion}=require('./lib/friday-companion-promotion.mjs')
    const {verifyFridayCompanionHumanReceipts}=require('./lib/friday-companion-human-receipts.mjs')
    const options={podcastDir:root,episode:ep,role:state.friday_scope_role}
    const proof=verifyFridayCompanionPromotion(options)
    verifyFridayCompanionHumanReceipts(options)
    if(proof.source_digest!==digest(state.source_sha256)||proof.candidate_manifest_sha256!==state.candidate_manifest_sha256
      ||!isDeepStrictEqual(proof.review_proof.reviews.map(x=>x.path),state.review_paths))return false
    return proof.review_proof.reviews.every(item=>{
      const original=state.draft_review_provenance?.[item.path]
      return original&&Object.keys(original).every(key=>isDeepStrictEqual(original[key],item[key]))
        &&regular(root,item.launcher_path)&&sha(path.join(root,item.launcher_path))===item.launcher_sha256
    })
  } catch {return false}
}
function releaseEvidenceSame(root, ep, prior) {
  return prior?.verified_evidence_sha256
    && isDeepStrictEqual(prior.verified_evidence_sha256,
      releaseEvidenceHashes(root, ep, prior.review_paths, prior.friday_scope_role))
}
function draftIsCurrent(root, ep) {
  try { return read(path.join(root, fridayCardDir(root, ep), 'card-data.json')).draft === true } catch { return false }
}
function checkStateStatus(jobDir, workerDir = jobDir) {
  const statePath = path.join(jobDir, 'latest.json')
  if (!fs.existsSync(statePath)) return null
  try {
    const rawState = read(statePath)
    const state = rawState.status === 'RESEARCH_CARD_SCOPE_VERIFIED' ? {...rawState,status:'CARDS_VERIFIED'} : rawState
    if (!state || typeof state.status !== 'string') return null
    if (state.active_child) return {
      status: processGroupAlive(state.active_child.pgid) ? 'PROCESS_WAITING' : 'REVIEW_REQUIRED', state,
    }
    // --check is read-only, but must not hide a prior reviewer rejection behind
    // a green-looking inventory.  RUNNING is only trusted while its owner PID
    // is still alive; a dead owner is reported as a review-required interruption
    // without mutating the receipt.
    if (state.status === 'RUNNING') {
      const ownerPath = path.join(workerDir, '.worker-lock', 'owner.json')
      try {
        const owner = read(ownerPath)
        if (Number.isInteger(owner.pid) && pidAlive(owner.pid)) return { status: 'RUNNING', state }
      } catch {}
      return { status: 'REVIEW_REQUIRED', state, stale_running: true }
    }
    if (['REVIEW_REQUIRED', 'REPAIR_REQUIRED', 'INPUT_BLOCKED', 'WAITING_CARD_INPUT', 'PROTECTED_SOURCE_CHANGED', 'RELEASE_BLOCKED',
      'RELEASE_FROZEN_AWAITING_ATTESTATION', 'FINAL_DISPUTED',
      'SOURCE_DRIFT_REVIEW_REQUIRED', 'INPUT_CHANGED_REVIEW_REQUIRED', 'OUTPUT_CHANGED_REVIEW_REQUIRED',
      'LAUNCHER_UNAVAILABLE','COMPANION_PROMOTION_REQUIRED'].includes(state.status)) return { status: state.status, state }
    return null
  } catch { return { status: 'REVIEW_REQUIRED', state: null, state_invalid: true } }
}
export function fullCardSourceSnapshot(root,ep) {
 const adoption=inspectDeliveryEvidence(root,ep,{marketProjection:resolveWednesdayMarketProjection})
 if(!adoption?.ok)throw Error(`FULL_CARD_ADOPTION_CHANGED ${adoption?.issues?.join(';') ?? 'missing'}`)
 const imported=readResearchImport(root,ep)
 const value=cardSourceSnapshot(root,ep)
 for(const rel of [`${ep}/draft.md`,`${ep}/title-and-description.md`,`data/delivery-jobs/${ep}/latest.json`,fullCardImportPath(ep)])value[rel]=sha(path.join(root,rel))
 value['$research_import']=digest(imported)
 return value
}
const typedFridayDefectInstructions = `REJECT者在簽findings SHA前，必須在自己findings新增defects陣列；ACCEPT不得有defects。每筆closed schema為{defect_id,kind,target:{ref:{path,sha256,bytes},pointer,observed},evidence:{ref:{path,sha256,bytes},pointer,expected}}。defect_id須provider前綴且本pair唯一；kind只用json_text_mismatch/v1或json_number_mismatch/v1。target.ref必是當版archive內card-data.json（carousel數字亦可draft-roster-projection.json）的exact原bytes；pointer是JSON pointer。evidence.ref必是同archive的研究raw（carousel market-pack.json/sector-board.json；companion inputs/raw/<sha>.json且source-map唯一宣告），expected是原件pointer完整值。文字只准真正可見的完整卡面字串，非metadata/日期/頁碼/子字串，並沿原renderer查實。數字僅diagnostic，不授權修復。內容無法證明即具體說缺件，不造typed缺陷；不能事後改原簽findings。`
const generationUsage = state => (state?.model_usage_history??[]).slice(state?.generation_usage_start??0)
function repairJson(value,pointer,observed,expected) {
 const keys=pointer.slice(1).split('/').map(k=>k.replace(/~1/gu,'/').replace(/~0/gu,'~'))
 let object=value
 for(const key of keys.slice(0,-1)){if(!object||!Object.hasOwn(object,key))throw Error('FRIDAY_REPAIR_TARGET_DRIFT');object=object[key]}
 const key=keys.at(-1)
 if(!object||!Object.hasOwn(object,key)||object[key]!==observed)throw Error('FRIDAY_REPAIR_TARGET_DRIFT')
 object[key]=expected
}
// Original typed findings grant only exact visible text substitution. Rebuilds
// still use the production renderer, then the same two reviewers and all gates.
function fridayRepairContract(root,ep,role,reservation) {
 const carousel=role===RESEARCH_CARD_ROLE,series=carousel?fridayCardDir(root,ep):`${ep}/${seriesProfile(role).seriesDirName}`
 const card=read(path.join(root,series,'card-data.json'));let expected=structuredClone(card)
 const defects=reservation.defects,unique=new Map()
 for(const d of defects){
  const key=`${d.target.ref.path}:${d.target.pointer}`,previous=unique.get(key)
  if(previous&&(previous.target.observed!==d.target.observed||previous.evidence.expected!==d.evidence.expected))throw Error('FRIDAY_REPAIR_CONFLICTING_CORRECTIONS')
  unique.set(key,d)
 }
 const corrections=[...unique.values()]
 for(const d of corrections){if(d.kind!=='json_text_mismatch/v1')throw Error('FRIDAY_REPAIR_UNSUPPORTED_CORRECTION');repairJson(expected,d.target.pointer,d.target.observed,d.evidence.expected)}
 let editorial=null
 if(!carousel){
  editorial=read(path.join(root,series,'editorial.json'))
  for(const d of corrections){
   let pointer=d.target.pointer
   if(pointer.startsWith('/cards/')){
    const match=pointer.match(/^\/cards\/(\d+)\/(watch|details\/\d+\/text)$/u)
    if(!match)throw Error('FRIDAY_REPAIR_EDITORIAL_MAPPING_REQUIRED')
    const cardRole=card.cards[Number(match[1])]?.role,index=editorial.slots.findIndex(slot=>slot.role===cardRole)
    if(index<0)throw Error('FRIDAY_REPAIR_EDITORIAL_MAPPING_REQUIRED')
    pointer=`/slots/${index}/${match[2]}`
   }
   if(!pointer.startsWith('/cover/')&&!pointer.startsWith('/slots/'))throw Error('FRIDAY_REPAIR_EDITORIAL_MAPPING_REQUIRED')
   repairJson(editorial,pointer,d.target.observed,d.evidence.expected)
  }
  const api=require('./lib/weekly-taiwan-watch.mjs'),input=api.loadWeeklyTaiwanWatch(path.join(root,series))
  expected=api.buildWeeklyTaiwanWatch({...input,editorial,editorialRaw:api.serializeJson(editorial)})
  for(const d of defects){const copy=structuredClone(expected);repairJson(copy,d.target.pointer,d.evidence.expected,d.evidence.expected)}
 }
 const sourceMap=carousel?null:read(path.join(root,series,'source-map.json'))
 const protectedNames=carousel?[`${series}/draft-roster-projection.json`,`${series}/render-options.json`]:[`${series}/calendar-feed.json`,`${series}/calendar.json`]
 if(sourceMap)for(const source of sourceMap.sources??[])protectedNames.push(`${series}/raw/${source.raw_sha256}.json`)
 const protectedMap=Object.fromEntries(protectedNames.map(n=>[n,sha(path.join(root,n))]))
 return {defects,verify(){
  verifyResearchCardCompletion(root,ep)
  if(editorial){
   const editorialRaw=fs.readFileSync(path.join(root,series,'editorial.json'))
   expected.built_from.editorial_sha256=crypto.createHash('sha256').update(editorialRaw).digest('hex')
   const mapExpected=structuredClone(sourceMap)
   if(mapExpected.raw_input_refs?.editorial){mapExpected.raw_input_refs.editorial.sha256=expected.built_from.editorial_sha256;mapExpected.raw_input_refs.editorial.bytes=editorialRaw.length}
   if(!isDeepStrictEqual(read(path.join(root,series,'source-map.json')),mapExpected))throw Error('FRIDAY_REPAIR_UNDECLARED_SOURCE_MAP_CHANGE')
  }
  if(!isDeepStrictEqual(read(path.join(root,series,'card-data.json')),expected))throw Error('FRIDAY_REPAIR_UNDECLARED_CARD_CHANGE')
  if(editorial&&!isDeepStrictEqual(read(path.join(root,series,'editorial.json')),editorial))throw Error('FRIDAY_REPAIR_UNDECLARED_EDITORIAL_CHANGE')
  for(const [n,h]of Object.entries(protectedMap))if(sha(path.join(root,n))!==h)throw Error('FRIDAY_REPAIR_PROTECTED_SOURCE_CHANGED')
 },instructions:`本次是已settled原具名REJECT授權的一次定點修復，不是例行第三輪；原完整封包保留。只准以下原typed字串observed→evidence.expected完整原研究字串，其他card-data欄位、feed/calendar、研究/稿件/原審核/owner用量/lock/mode/cap不變。companion只在原editorial對應cover/slots改同一值，更新source-map原editorial ref並走原build/renderer；carousel只改被定位card-data字串再走原renderer。不得新增人審收據、沿舊ACCEPT或變更其他role。原typed defects=${JSON.stringify(defects)}。修復後runner新capture，原Claude與Codex各只審一次新pair。`}
}
const RESEARCH_EXECUTION = Symbol('fixed research card execution')
const FULL_EXECUTION = Symbol('full episode after independent research')
const FRIDAY_RESEARCH_EXECUTION = Symbol('future Friday sealed research')
const FRIDAY_COMPANION_EXECUTION = Symbol('future Friday fixed companion execution')

export function fridayHasBoundRepairFinding(root,prior) {
 if(!prior?.output_sha256||!prior?.source_sha256)return false
 return [...new Set([...(prior.review_paths??[]),...(prior.draft_review_paths??[])])].some(rel=>{
  if(typeof rel!=='string'||path.isAbsolute(rel)||rel.split('/').some(p=>!p||p==='.'||p==='..')||!regular(root,rel))return false
  const file=path.join(root,rel)
  if(prior.rejected_review_sha256?.[rel]!==sha(file))return false
  const text=fs.readFileSync(file,'utf8')
  const proof=prior.draft_review_provenance?.[rel]
  const findings=text.split(/\r?\n/u).filter(line=>line.startsWith('CARD_DEFECT:'))
  const anchor=findings.length===1?/^CARD_DEFECT:\s+(.+?\.(?:json|html?|png|jpe?g|md)):(\S[^\r\n]{7,})$/u.exec(findings[0]):null
  const known=anchor&&[...Object.keys(prior.output_sha256),...Object.keys(prior.source_sha256)].some(p=>p===anchor[1]||path.posix.basename(p)===anchor[1])
  return proof?.launcher_code===0&&proof.review_sha256===sha(file)&&singleLine(text,'CARD_REVIEW_RUN_NONCE')===proof.nonce
   &&singleLine(text,'CARD_REVIEW_VERDICT')==='REJECT'
   &&singleLine(text,'CARD_SUBJECT_SHA256')===digest(prior.output_sha256)
   &&singleLine(text,'CARD_SOURCE_SHA256')===digest(prior.source_sha256)&&Boolean(known)
 })
}
function fridayScopeContext(options) {
 if(!FRIDAY_CARD_ROLES.includes(options.role)||options.rescueAuthority!=null||options.reviewedRepairAuthority!=null||options.verifyReviewedOnly)throw Error('FRIDAY_SCOPE_ARGUMENTS')
 const root=path.resolve(options.podcastDir??DEFAULT_ROOT),current=loadEpisodeContract({podcastDir:root,episodeArg:options.episodeArg??'auto'})
 if(current.slotType!=='fri'||current.registry.air_date<'2026-10-23'||current.episode<60)throw Error('FRIDAY_SCOPE_NOT_APPLICABLE')
 const now=options.now??new Date(),window=fridayCardsWindow({airDate:current.registry.air_date,now})
 return {root,current,ep:current.episodeArg,now,window}
}
function fridayScopeResult(role,result) {
 const verified=['CARDS_VERIFIED','ALREADY_VERIFIED','RESEARCH_CARD_SCOPE_VERIFIED'].includes(result.status)
 return {...result,friday_scope_api:'friday-card-scope/v1',role,formal:verified,verified,
  missing:verified?[]:result.waiting_inputs?.flatMap(x=>x.missing??[])??result.input_errors??[result.reason??result.error??result.status],
  step:verified?'verified':result.step??(result.status==='COMPANION_PROMOTION_REQUIRED'?'draft-accepted-awaiting-promotion':'card-worker'),owner:result.owner??(result.status==='COMPANION_PROMOTION_REQUIRED'?'release-proof-owner':'card-owner')}
}
function fridayCompanionPriorPaths(root,ep,role) {
 if(role!=='weekly_event_review')return []
 const registry=read(path.join(root,'episode-registry.json')),current=registry.episodes?.[ep]
 const {resolvePriorFriday,ambiguousPriorFridayMessage}=require('./lib/previous-friday.mjs')
 const {prior,ambiguous}=resolvePriorFriday(registry.episodes,{airDate:current?.air_date,episode:current?.episode})
 if(ambiguous)throw Error(ambiguousPriorFridayMessage(ambiguous))
 if(!prior)throw Error('FRIDAY_EVENT_PRIOR_FRIDAY_MISSING')
 return [`${prior.episodeArg}/每週台股大小事/editorial.json`,`${prior.episodeArg}/上週大小事開獎/editorial.json`]
}
// A settled research producer already ran the full research checker before
// sealing these exact bytes. Card promotion may add this episode's issuance;
// that must not replay selection with a different population for companions.
// Revalidate every consumed original and bound method instead, on every read.
export function verifyFridayCompanionResearchInputs(root,ep,role) {
 if(!['weekly_taiwan_watch','weekly_event_review'].includes(role))throw Error('FRIDAY_COMPANION_BOUND_ROLE')
 const completion=verifyResearchCardCompletion(root,ep)
 const raw=(rel)=>{
  if(typeof rel!=='string'||path.isAbsolute(rel)||rel.includes('\\')||rel.includes('\0')||rel.split('/').some(p=>!p||p==='.'||p==='..'))throw Error('FRIDAY_COMPANION_BOUND_PATH')
  let file=root
  for(const part of rel.split('/')){file=path.join(file,part);if(fs.lstatSync(file).isSymbolicLink())throw Error(`FRIDAY_COMPANION_BOUND_ALIAS ${rel}`)}
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try {
   const before=fs.fstatSync(fd)
   if(!before.isFile()||before.nlink!==1)throw Error(`FRIDAY_COMPANION_BOUND_FILE ${rel}`)
   const bytes=fs.readFileSync(fd),after=fs.fstatSync(fd)
   if(['dev','ino','size','mtimeMs','ctimeMs','nlink'].some(k=>before[k]!==after[k]))throw Error(`FRIDAY_COMPANION_BOUND_DRIFT ${rel}`)
   return bytes
  }finally{fs.closeSync(fd)}
 }
 const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
 if(hash(raw('tools/cowork-brief.schema.json'))!==COWORK_BRIEF_SCHEMA_SHA256)throw Error('FRIDAY_COMPANION_BOUND_SCHEMA_PIN')
 const brief=JSON.parse(raw(`${ep}/cowork/brief.research.json`))
 const current=loadEpisodeContract({podcastDir:root,episodeArg:ep})
 if(!validateCoworkBriefSchema(brief)||brief.episode!==ep||brief.phase!=='research'||brief.slot_type!=='fri'||brief.air_date!==current.registry.air_date)throw Error('FRIDAY_COMPANION_BOUND_BRIEF')
 const methods=readActiveBoundMethodSnapshots({podcastDir:root,episode:ep}).inputs
 const inputs=[...brief.required_inputs,...(brief.optional_inputs??[]).filter(row=>row.consumable===true)]
 if(new Set(inputs.map(row=>row.role)).size!==inputs.length||new Set(inputs.map(row=>row.path)).size!==inputs.length)throw Error('FRIDAY_COMPANION_BOUND_DUPLICATE')
 for(const row of inputs){
  const method=methods.find(item=>item.role===row.role)
  if(method&&(method.source_path!==row.path||method.sha256!==row.sha256||method.bytes!==row.bytes))throw Error(`FRIDAY_COMPANION_BOUND_METHOD ${row.role}`)
  const rel=method?.snapshot_path??row.path,bytes=raw(rel)
  const registryTransition=!method&&row.role==='episode_registry'&&rel==='episode-registry.json'
    &&compatibleFridayBriefRegistrySha(path.join(root,rel),ep,row.sha256,row.bytes)
  if((bytes.length!==row.bytes||hash(bytes)!==row.sha256)&&!registryTransition)throw Error(`FRIDAY_COMPANION_BOUND_INPUT ${row.role} ${row.path}`)
 }
 // Re-read the producer seal after input verification; this is never a new
 // seal, report regeneration, or permission to modify source originals.
 if(!isDeepStrictEqual(completion,verifyResearchCardCompletion(root,ep)))throw Error('FRIDAY_COMPANION_BOUND_COMPLETION_DRIFT')
 return {status:'SEALED_RESEARCH_INPUTS_VERIFIED',inputs:inputs.length,completion}
}

export function fridayCompanionSourceSnapshot(root,ep,role) {
 if(!['weekly_taiwan_watch','weekly_event_review'].includes(role))throw Error('FRIDAY_COMPANION_ROLE')
 const {completion}=verifyFridayCompanionResearchInputs(root,ep,role),brief=read(path.join(root,ep,'cowork/brief.research.json'))
 const methods=readActiveBoundMethodSnapshots({podcastDir:root,episode:ep}).inputs
 const methodRoles=new Set(methods.map(x=>x.role))
 const inputs=[...(brief.required_inputs??[]),...(brief.optional_inputs??[]).filter(x=>x.consumable===true)].filter(x=>!methodRoles.has(x.role))
 if(inputs.some(x=>/(?:^|\/)(?:draft\.md|broadcast-script\.md|title-and-description\.md)$/u.test(x.path??'')))throw Error('FRIDAY_COMPANION_SCRIPT_DEPENDENCY')
 const files=new Set([...inputs.map(x=>x.path),...methods.map(x=>x.snapshot_path),completion.path,
  `${ep}/cowork/brief.research.json`,`${ep}/cowork/source-freeze.json`,`${ep}/cowork/staged/research-pack.md`,
  `${ep}/cowork/staged/event-review-verdicts.json`,`${ep}/cowork/staged/event-forward-register.json`,
  `${ep}/audience-brief.json`,`${ep}/cowork/audience-brief-promotion.json`,`${ep}/cowork/method-snapshots/manifest.json`,
  ...Object.keys(completion.sources ?? {}),...fridayCompanionPriorPaths(root,ep,role)])
 const {fridayRuntimeResourceNames,assertFridayResearchRuntimeInputs}=require('./lib/friday-runtime-resources.mjs')
 assertFridayResearchRuntimeInputs({root,episode:ep,brief})
 for(const rel of fridayRuntimeResourceNames())files.add(rel)
 files.add('data/weekly-taiwan-watch-authorities.json')
 const series=`${ep}/${seriesProfile(role).seriesDirName}`,map=`${series}/source-map.json`
 files.add(map)
 if(regular(root,map))for(const source of read(path.join(root,map)).sources??[]){
  // A failed fetch has a bound receipt, but never an invented empty raw file.
  if(source.raw_sha256===null&&source.retrieval_status==='fetch_failed'&&typeof source.retrieval_note==='string'&&source.retrieval_note.trim())continue
  if(!/^[a-f0-9]{64}$/u.test(source.raw_sha256??''))throw Error('FRIDAY_COMPANION_RAW_REF')
  files.add(`${series}/raw/${source.raw_sha256}.json`)
 }
 const snapshot=Object.fromEntries([...files].sort().map(rel=>[rel,regular(root,rel)?fridaySourceBindingSha({root,episode:ep,name:rel,bytes:fs.readFileSync(path.join(root,rel))}):null]))
 const selected=resolveFridayCardGeneration(root,ep,role)
 if(regular(root,`${selected.evidenceDirectory}/promotion-plan.json`)){
  // The typed producer's original before/after contract verifies canonical
  // approval metadata. Its signed review still names the pending source-map.
  const {inspectFridayCompanionPromotionTransition}=require('./lib/friday-companion-promotion.mjs')
  const proof=inspectFridayCompanionPromotionTransition({podcastDir:root,episode:ep,role})
  const archivedMap=`${path.posix.dirname(proof.candidate_manifest)}/inputs/source-map.json`
  const pendingHash=sha(path.join(root,archivedMap))
  if(proof.source_proof.source_sha256[map]!==pendingHash)throw Error('FRIDAY_COMPANION_SOURCE_MAP_PROOF_DRIFT')
  snapshot[map]=pendingHash
 }
 return snapshot
}
export function fridayCompanionCandidateSubject(root, episode, role) {
 const selected=resolveFridayCardGeneration(root,episode,role)
 if(regular(root,`${selected.evidenceDirectory}/promotion-complete.json`)){
  const {verifyFridayCompanionPromotion}=require('./lib/friday-companion-promotion.mjs')
  const proof=verifyFridayCompanionPromotion({podcastDir:root,episode,role}),manifest=read(path.join(root,proof.candidate_manifest))
  if(sha(path.join(root,proof.candidate_manifest))!==proof.candidate_manifest_sha256)throw Error('FRIDAY_CANDIDATE_CURRENT_DRIFT')
  const source_sha256=fridayCompanionSourceSnapshot(root,episode,role)
  return {schema_version:'friday-companion-candidate-subject/v1',episode,role,air_date:manifest.air_date,manifest_path:proof.candidate_manifest,
   manifest_sha256:proof.candidate_manifest_sha256,source_digest:manifest.source_digest,outputs:manifest.outputs,created_at:manifest.created_at,
   research_source_digest:digest(source_sha256),research_source_sha256:source_sha256}
 }
 const {loadWeeklyTaiwanWatch}=require('./lib/weekly-taiwan-watch.mjs')
 const {planFridayCompanionCandidate}=require('./lib/friday-companion-candidate.mjs')
 const {collectFridayCompanionCandidate}=require('./lib/friday-companion-promotion.mjs')
 const current=loadEpisodeContract({podcastDir:root,episodeArg:episode})
 const input=loadWeeklyTaiwanWatch(path.join(root,episode,seriesProfile(role).seriesDirName))
 const plan=planFridayCompanionCandidate({podcastDir:root,episode,airDate:current.registry.air_date,role,input})
 const candidate=collectFridayCompanionCandidate({podcastDir:root,episode,role,candidateManifest:`${plan.directory}/candidate-manifest.json`})
 const source_sha256=fridayCompanionSourceSnapshot(root,episode,role)
 return {...candidate,research_source_digest:digest(source_sha256),research_source_sha256:source_sha256}
}
// Original paired reviews are durable evidence, never permission to purchase
// a repair. Both terminal verdicts keep the same candidate/source identity.
function fridayOriginalPairOptions(root,episode,role,state,now) {
 const carousel=role===RESEARCH_CARD_ROLE,archive=state.draft_archive
 const candidatePath=carousel?`${archive?.archive_root}/${archive?.payload_ref?.path}`:state.candidate_manifest
 const candidateRef=carousel?{...archive?.payload_ref,path:candidatePath}:{path:candidatePath,sha256:state.candidate_manifest_sha256,bytes:fs.statSync(path.join(root,candidatePath)).size}
 return {root,episode,role,attempt:state.attempts,subject:carousel?archive?.payload?.subject:state.candidate_manifest_sha256,
  sourceSha256:state.source_sha256,outputSha256:carousel?archive?.payload?.output_sha256:state.candidate_output_sha256,candidateRef,
  reviewPaths:state.draft_review_paths,reviewProvenance:state.draft_review_provenance,usageHistory:generationUsage(state),
  ...(resolveFridayCardGeneration(root,episode,role).generation===2?{ownerUsageHistory:state.model_usage_history}:{}),
  pendingModelLaunch:state.pending_model_launch??null,activeChild:state.active_child??null,usageHistoryIncomplete:state.model_usage_history_incomplete===true,now}
}
export async function inspectFridayCardScope(options={}) {
 return runFridayCardScope({...options,check:true})
}
export async function runFridayCardScope(options={}) {
 const {root,current,ep,now,window}=fridayScopeContext(options),role=options.role
 const waiting=(status,missing,owner='card-owner',execution={})=>fridayScopeResult(role,{episode:ep,air_date:current.registry.air_date,status,waiting_inputs:[{role,missing}],step:owner==='research-producer'?'research-completion':'scope-input',owner,model_calls:0,...execution})
 if(window.status==='NOT_DUE')return waiting('NOT_DUE',['尚未到本集盤後15:30'])
 const actualWindow=fridayCardsWindow({airDate:current.registry.air_date,now:(options.clock??(()=>new Date()))()})
 const check=options.check===true||!window.canProduce||!actualWindow.canProduce
 if(check&&hasFridayCopy(root,ep))return waiting('REVIEW_REQUIRED',['本集有受控copy amendment；deadline inspector不啟動Chromium或重新跑producer，需專用exact覆核'])
 try {
  verifyResearchCardCompletion(root,ep)
  const brief=read(path.join(root,ep,'cowork/brief.research.json'))
  if(brief.air_date!==current.registry.air_date||brief.slot_type!=='fri')throw Error('FRIDAY_RESEARCH_AIR_DATE_DRIFT')
 } catch(error) {return waiting(regular(root,`data/research-card-inputs/${ep}/verified.json`)?'INPUT_BLOCKED':'CONTENT_PENDING',[error.message],'research-producer')}
 if(role==='weekly_event_review') {
  try {const missing=fridayCompanionPriorPaths(root,ep,role).filter(rel=>!regular(root,rel));if(missing.length)return waiting('CONTENT_PENDING',missing,'research-producer')}
  catch(error){return waiting('INPUT_BLOCKED',[error.message],'research-producer')}
 }
 // A dead coordinator does not prove its model process is gone. Inspect only
 // the fixed card ledgers, never an author child or arbitrary caller path.
 const cardDirs=[`data/card-jobs/${ep}`,`data/research-card-jobs/${ep}`,fullCardDirectory(ep),...['weekly_taiwan_watch','weekly_event_review'].map(role=>`data/friday-card-scopes/${ep}/${role}`)]
 for(const directory of cardDirs) {
  if(!regular(root,`${directory}/latest.json`))continue
  const state=read(path.join(root,directory,'latest.json')),child=state.active_child
  if(child&&(!Number.isInteger(child.pgid)||(options.groupAlive??processGroupAlive)(child.pgid)))return waiting('PROCESS_WAITING',[`${directory}：圖卡子程序仍存活或身分未明；不回收它的writer鎖`],'card-owner',{active_child:child})
  if(state.pending_model_launch&&!child)return waiting('REVIEW_REQUIRED',[`${directory}：前次模型啟動結果未明，保留原額度及程序證據`],'card-owner',{pending_model_launch:state.pending_model_launch})
 }
 try { resolveFridayCardGeneration(root,ep,role) } catch(error) { return waiting('INPUT_BLOCKED',[error.message]) }
 const internal={...options,podcastDir:root,episodeArg:ep,now,check,clock:options.clock??(()=>new Date())}
 if(role===RESEARCH_CARD_ROLE) {
  const owner=resolveFridayCardLifecycle(root,ep)
  if(!owner.owner) {
   if(check)return waiting('WAITING_CARD_OWNER',['sealed研究已驗；尚未由固定scope入口綁定card owner'])
   try {bindResearchCardOwner(root,ep);verifyResearchCardCompletion(root,ep)}
   catch(error) {return waiting('INPUT_BLOCKED',[error.message])}
  }
  return fridayScopeResult(role,await runCardJobInternal(internal,FRIDAY_RESEARCH_EXECUTION))
 }
 const helper=await import('./lib/research-card-lane.mjs')
 if(typeof helper.bindFridayCompanionOwner!=='function'||typeof helper.resolveFridayCompanionLifecycle!=='function')return waiting('HOOK_REQUIRED',['固定companion selector helper仍在施工'])
 let owner=helper.resolveFridayCompanionLifecycle(root,ep,role)
 if(!owner.owner) {
  for(const directory of [`data/card-jobs/${ep}`,fullCardDirectory(ep)]) {
   if(!regular(root,`${directory}/latest.json`))continue
   const legacy=read(path.join(root,directory,'latest.json'))
   if((legacy.attempts??0)>0||(legacy.model_usage_history??[]).some(item=>item.usage_status!=='not_started'))return waiting('INPUT_BLOCKED',['既有付費card/full歷史不能由新companion namespace重設；須先核原role用量'])
  }
  if(check)return waiting('WAITING_CARD_OWNER',['sealed研究已驗；此companion owner尚未綁定'])
  owner=helper.bindFridayCompanionOwner(root,ep,role)
 }
 verifyResearchCardCompletion(root,ep)
 return fridayScopeResult(role,await runCardJobInternal(internal,{kind:FRIDAY_COMPANION_EXECUTION,role,directory:owner.directory}))
}


export async function runCardJob(options = {}) {
  if(options.rescueAuthority != null || options.reviewedRepairAuthority != null)return runCardJobInternal(options)
  const root = path.resolve(options.podcastDir ?? DEFAULT_ROOT)
  const current = loadEpisodeContract({ podcastDir: root, episodeArg: options.episodeArg ?? 'auto' })
  const ep = current.episodeArg
  if(current.slotType==='fri'&&current.episode>=FIRST_GENERIC_RELEASE_EPISODE&&current.registry.air_date>='2026-10-23'&&!hasFridayCopy(root,ep)) {
    // Every ordinary caller consumes the same role receipts, including debt
    // inspection after Friday. Never import these cards into legacy FULL.
    const {runFridayCardsJob}=await import('./run-friday-cards-job.mjs')
    const {verifyReviewedOnly,...scopeOptions}=options
    const result=await runFridayCardsJob({...scopeOptions,podcastDir:root,episodeArg:ep,check:Boolean(options.check||verifyReviewedOnly),
      worker:{inspect:o=>inspectFridayCardScope({...scopeOptions,...o}),run:o=>runFridayCardScope({...scopeOptions,...o})}})
    return {...result,slot_type:current.slotType,exception:current.registry.exception,expected_roles:[...FRIDAY_CARD_ROLES],sets:inspectCardSets(root,current),
      friday_cards_status:result.status,status:result.status==='DEADLINE_MISSED'?'REPAIR_REQUIRED':result.status,
      waiting_inputs:result.groups.filter(group=>!group.formal).map(group=>({role:group.role,missing:group.missing})),
      ...(result.status==='DEADLINE_MISSED'?{reason:'friday_deadline_missed',next_action:`週五22:00已截止；Code核對原scope收據，不重買模型。${result.groups.filter(group=>!group.formal).map(group=>`${group.label}：${group.step}／${group.owner}`).join('；')}`}:{})}
  }
  let owner, inventory
  try {
    owner = resolveFridayCardLifecycle(root, ep)
    if (!owner.owner && hasFridayCopy(root, ep)) return runCardJobInternal(options)
    inventory = inspectCardSets(root, current)
  } catch (error) {
    if (/^(?:CARD_ROLE_CONTRACT_DRIFT|UNKNOWN_OR_EMPTY_CARD_ROLES)/u.test(error.message)) throw error
    const roles = current.type.required_artifact_roles.filter(role => !NON_CARD_ROLES.includes(role))
    return {episode:ep,air_date:current.registry.air_date,slot_type:current.slotType,expected_roles:roles,
      sets:roles.map(role=>({role,status:'INPUT_BLOCKED',error:error.message})),status:'INPUT_BLOCKED',error:error.message,model_calls:0}
  }
  const base = { episode: ep, air_date: current.registry.air_date, slot_type: current.slotType,
    expected_roles: inventory.map(s => s.role), sets: inventory, model_calls: 0 }
  const marker = present(root, `${ep}/${AUTHOR_TRANSACTION_RELATIVE}`) ? 'AUTHOR_TRANSACTION_BLOCKED'
    : present(root, `${ep}/cowork/inbox-transaction.json`) ? 'INBOX_TRANSACTION_BLOCKED' : null
  if(!owner.owner && !options.check) {
    const now=options.now ?? new Date()
    const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',dateStyle:'short'}).format(now)
    const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',hour:'2-digit',hourCycle:'h23'}).format(now))
    const next=new Date(`${current.registry.air_date}T12:00:00Z`);next.setUTCDate(next.getUTCDate()+1)
    if(date>next.toISOString().slice(0,10)||(date===next.toISOString().slice(0,10)&&hour>=2))return runCardJobInternal(options)
  }
  const independent = current.slotType === 'fri' && current.episode >= FIRST_GENERIC_RELEASE_EPISODE
    && (owner.owner || marker)
  if (!independent) return runCardJobInternal(options)
  if (owner.owner && !marker && regular(root, `${ep}/draft.md`)) {
    try {
      verifyResearchCardCompletion(root,ep)
      const adopted = inspectDeliveryEvidence(root, ep, {marketProjection:resolveWednesdayMarketProjection})
      if (!adopted?.ok) return {...base,status:'WAITING_CARD_INPUT',input_errors:adopted?.issues ?? ['缺當版稿件採用與完整互審證據'],model_calls:0}
      const imported = regular(root, fullCardImportPath(ep))
      const scope = await runCardJobInternal({...options,check:true}, RESEARCH_EXECUTION)
      if (!['ALREADY_VERIFIED','CARDS_VERIFIED'].includes(scope.status)) {
        const pending = options.check ? scope : await runCardJobInternal(options, RESEARCH_EXECUTION)
        return {...base,status:'WAITING_CARD_INPUT',research_lane:{...pending,
          status:['ALREADY_VERIFIED','CARDS_VERIFIED'].includes(pending.status) ? 'RESEARCH_CARD_SCOPE_VERIFIED' : pending.status},
          model_calls:pending.model_calls ?? pending.steps?.filter(step=>MODEL_STEPS.has(step.label)).length ?? 0,
          full_episode_blocker:'RESEARCH_SCOPE_PENDING',
          next_action:'稿件已採用；研究 scope 沿原額度及人工修復入口續作。研究驗收後，下一輪精確匯入完整 lane。'}
      }
      if (!imported) {
        if (options.check) return {...base,status:'REVIEW_REQUIRED',reason:'full_episode_research_import_pending',model_calls:0}
        const writer=acquireCardWriter(root,ep)
        if(!writer)return {...base,status:'WORKER_BUSY',model_calls:0}
        try {
          const state=read(path.join(root,owner.directory,'latest.json'))
          const hashes=Object.fromEntries(Object.entries(cardHashes(root,ep,[RESEARCH_CARD_ROLE])).filter(([rel])=>rel!=='card-qa.config.json').map(([rel,hash])=>[`${ep}/${rel}`,hash]))
          sealResearchImport(root,ep,state,hashes)
        } finally {writer.release()}
      }
      readResearchImport(root,ep)
      return runCardJobInternal(options,FULL_EXECUTION)
    } catch(error) {return {...base,status:'INPUT_BLOCKED',error:error.message,model_calls:0}}
  }
  const summary = { schema_version: RESEARCH_CARD_SCHEMA, episode: ep, role: RESEARCH_CARD_ROLE }
  const required = ['cowork/brief.research.json', 'cowork/source-freeze.json', 'cowork/staged/research-pack.md',
    'audience-brief.json', 'cowork/audience-brief-promotion.json', 'biaotai-scan.json', 'selection-preflight.json',
    'selection-first-pass.json', 'selection-finalization.json']
  const missing = required.filter(p => !regular(root, `${ep}/${p}`))
  let research
  const admissionBlockers = []
  if (marker) {
    const authorFile = `data/author-jobs/${ep}/latest.json`
    const author = regular(root, authorFile) ? read(path.join(root,authorFile)) : null
    if (author?.window === '16:30') admissionBlockers.push('AUTHOR_RETRY_POSSIBLE')
    if (!owner.owner && regular(root, `data/research-card-inputs/${ep}/verified.json`)) {
      try { verifyResearchCardCompletion(root,ep) }
      catch { admissionBlockers.push('AUTHOR_RESEARCH_SETTLEMENT_REQUIRED') }
    }
    if (!regular(root, `data/research-card-inputs/${ep}/verified.json`)
      && (!regular(root, `${ep}/cowork/brief.writing.json`) || author?.phase !== 'writing'
        || !author?.source_sha256?.writing_brief)) admissionBlockers.push('AUTHOR_RESEARCH_SETTLEMENT_REQUIRED')
  }
  if (admissionBlockers.length) research = {...summary,status:'WAITING_AUTHOR_SETTLED',admission_blockers:admissionBlockers,missing,model_calls:0}
  else if (missing.length) research = { ...summary, status: 'WAITING_CARD_INPUT', missing, model_calls: 0 }
  else {
    try {
      // A live author group is unsafe even when its parent/transaction was interrupted.
      for (const lane of ['author-jobs', 'card-jobs']) {
        const f = `data/${lane}/${ep}/latest.json`
        if (!regular(root, f)) continue
        const state = read(path.join(root, f))
        const child = state.active_child ?? (state.child && !state.child.finished_at ? state.child : null)
        if (child && (!Number.isInteger(child.pgid) || processGroupAlive(child.pgid))) {
          return { ...base, status: marker ?? 'WAITING_CARD_INPUT', research_lane: { ...summary, status: 'PROCESS_WAITING', active_child: child } }
        }
      }
      const completed = regular(root, `data/research-card-inputs/${ep}/verified.json`)
      if (completed) verifyResearchCardCompletion(root, ep)
      else authorWritingResearchProof(root, ep)
      const author = regular(root, `data/author-jobs/${ep}/latest.json`) ? read(path.join(root, `data/author-jobs/${ep}/latest.json`)) : null
      if (marker && author?.window !== '18:30') {
        return { ...base, status: marker, research_lane: {...summary,status:'WAITING_AUTHOR_SETTLED',model_calls:0} }
      }
      if (!owner.owner && options.check) research = { ...summary, status: 'WAITING_CARD_INPUT', reason: 'research_owner_not_bound' }
      else if (options.check) research = completed ? await runCardJobInternal(options, RESEARCH_EXECUTION) : {...summary,status:'WAITING_CARD_INPUT',reason:'verified_research_not_sealed',model_calls:0}
      else {
        const leaseFile = path.join(root, `data/research-card-jobs/${ep}`, 'guard-lease.json')
        if (fs.existsSync(leaseFile)) {
          const lease = read(leaseFile)
          const priorFile = path.join(root, owner.directory, 'latest.json')
          const prior = fs.existsSync(priorFile) ? read(priorFile) : null
          const liveChild = prior?.active_child && (!Number.isInteger(prior.active_child.pgid) || processGroupAlive(prior.active_child.pgid))
          const cardLock = path.join(root, 'data/card-jobs', ep, '.worker-lock/owner.json')
          const lockOwner = fs.existsSync(cardLock) ? read(cardLock) : null
          if (liveChild || (fs.existsSync(path.dirname(cardLock)) && !pidGone(lockOwner?.pid)) || !pidGone(lease.pid)) {
            return {...base,status:marker ?? 'WAITING_CARD_INPUT',research_lane:{...summary,status:'PROCESS_WAITING',model_calls:0}}
          }
          releaseGuard({podcastDirArg:root,episodeArg:ep,token:lease.token})
          fs.unlinkSync(leaseFile)
        }
        let guard
        try { guard = acquireGuard({podcastDirArg:root,episodeArg:ep,actor:'code'}) }
        catch (error) { return { ...base, status: marker ?? 'WAITING_CARD_INPUT', research_lane: {...summary,status:'WAITING_AUTHOR_SETTLED',error:error.message,model_calls:0} } }
        let leaseWritten = false
        try {
          // Initial ownership is a terminal-author transaction, regardless of
          // which producer sealed the research completion. Re-read under guard.
          if (!owner.owner) {
            const latest = read(path.join(root, `data/author-jobs/${ep}/latest.json`))
            const child = latest.active_child ?? latest.child
            if (!present(root, `${ep}/${AUTHOR_TRANSACTION_RELATIVE}`)
              || latest.status !== 'AUTHOR_CHILD_FAILED' || latest.window !== '18:30'
              || !child?.finished_at || child.group_gone !== true
              || (Number.isInteger(child.pgid) && processGroupAlive(child.pgid))) {
              return {...base,status:marker ?? 'WAITING_CARD_INPUT',research_lane:{...summary,status:'WAITING_AUTHOR_SETTLED',model_calls:0}}
            }
            owner = bindResearchCardOwner(root, ep)
          }
          fs.writeFileSync(leaseFile, JSON.stringify({pid:process.pid,token:guard.token})+'\n',{flag:'wx',mode:0o600})
          leaseWritten = true
          if (!completed) await sealResearchFromAuthorWriting({podcastDir:root,episode:ep,guardToken:guard.token})
          verifyResearchCardCompletion(root,ep)
        } finally {
          // This short transaction only seals research. The card writer lease
          // and exact-source checks protect the long model run without blocking
          // unrelated same-episode author/delivery/recording operations.
          releaseGuard({podcastDirArg:root,episodeArg:ep,token:guard.token})
          if (leaseWritten) fs.unlinkSync(leaseFile)
        }
        research = await runCardJobInternal(options, RESEARCH_EXECUTION)
      }
    } catch (error) { research = { ...summary, status: 'INPUT_BLOCKED', error: error.message, model_calls: 0 } }
  }
  return { ...base, model_calls: research.model_calls ?? research.steps?.filter(step => MODEL_STEPS.has(step.label)).length ?? 0, sets: inspectCardSets(root, current), status: marker ?? 'WAITING_CARD_INPUT',
    research_lane: { ...research, ...summary, status: ['CARDS_VERIFIED', 'ALREADY_VERIFIED'].includes(research.status) ? 'RESEARCH_CARD_SCOPE_VERIFIED' : research.status,
      receipt: owner.owner ? `${owner.directory}/latest.json` : null },
    ...(!marker && regular(root,`${ep}/draft.md`) ? {full_episode_blocker:'FULL_EPISODE_IMPORT_REQUIRED'} : {}),
    waiting_inputs: inventory.filter(s => s.role !== RESEARCH_CARD_ROLE).map(s => ({role:s.role,label:s.label,
      missing:regular(root,`${ep}/draft.md`) ? ['full-episode dual review and remaining card production'] : ['adopted script and full-episode review']})),
    next_action: !marker && regular(root,`${ep}/draft.md`)
      ? 'FULL_EPISODE_IMPORT_REQUIRED：稿件已採用；另兩組仍缺整集雙審及卡片製作，主責須承接受控匯入。保留獨立研究卡收據與額度，不重畫、不 reset，不代表三組完成。'
      : '研究卡獨立驗收；另兩組仍待採用稿及整集雙審，不代表三組完成、錄音、Notion 或發布。' }
}

async function runCardJobInternal({ podcastDir = DEFAULT_ROOT, workspaceRoot = null, now = new Date(), check = false,
  episodeArg = 'auto', verifyReviewedOnly = false, rescueAuthority = null, reviewedRepairAuthority = null,
  runner = runChild, groupAlive = processGroupAlive, diskSpace = null, producerBusy = releaseProducerBusy,
  verifySelectionReport = null, inspectMainline = inspectResearchMainlinePreflight, marketProjection = resolveWednesdayMarketProjection, afterChild = () => {}, clock = () => new Date(),
  calendarSourceHandle = null } = {}, capability = null) {
  const companionRole=capability?.kind===FRIDAY_COMPANION_EXECUTION?capability.role:null
  const futureFriday=capability===FRIDAY_RESEARCH_EXECUTION||Boolean(companionRole)
  const researchOnly=capability===RESEARCH_EXECUTION||capability===FRIDAY_RESEARCH_EXECUTION
  const scopeOnly=researchOnly||Boolean(companionRole)
  const scopeRole=companionRole??RESEARCH_CARD_ROLE
  const fullContinuation=capability===FULL_EXECUTION
  const roundLimit=futureFriday?1:AUTOMATIC_ROUNDS
  let generationContext=null
  let sourceContext=null
  const jobDirectory=ep=>futureFriday?resolveFridayCardGeneration(root,ep,scopeRole).evidenceDirectory:companionRole?capability.directory:researchOnly?resolveFridayCardLifecycle(root,ep).directory:fullContinuation?fullCardDirectory(ep):`data/card-jobs/${ep}`
  const carouselSource=(root,ep)=>researchOnly&&regular(root,`${resolveFridayCardGeneration(root,ep,RESEARCH_CARD_ROLE).ownerDirectory}/equivalence-mode.json`)
    ?fridayCarouselReviewSourceSnapshot(root,ep):cardSourceSnapshot(root,ep)
  const currentSources=(root,ep)=>companionRole?fridayCompanionSourceSnapshot(root,ep,companionRole):fullContinuation?fullCardSourceSnapshot(root,ep):carouselSource(root,ep)
  const currentReviewedSources=(root,ep,prior)=>companionRole?fridayCompanionSourceSnapshot(root,ep,companionRole):fullContinuation?fullCardSourceSnapshot(root,ep):prior?.review_protocol===CAROUSEL_PROTOCOL?fridayCarouselReviewSourceSnapshot(root,ep):reviewedCardSourceSnapshot(root,ep,prior)
  const scopedState=value=>researchOnly&&value?{...value,status:value.status==='RESEARCH_CARD_SCOPE_VERIFIED'?'CARDS_VERIFIED':value.status}:value
  const persistState=(file,value)=>{
    if(generationContext?.generation===2){
      const originalPath=path.join(root,generationContext.evidenceDirectory,'latest.json')
      const original=fs.existsSync(originalPath)?read(originalPath):null
      value={...value,generation_ref:generationContext.descriptor_ref,
        generation_usage_start:value.generation_usage_start??original?.generation_usage_start,
        repair_reservation_ref:value.repair_reservation_ref??original?.repair_reservation_ref,
        repair_consume_intent_ref:value.repair_consume_intent_ref??original?.repair_consume_intent_ref}
      const selection=resolveFridayCardGeneration(root,value.episode,scopeRole)
      if(!isDeepStrictEqual(selection.descriptor_ref,generationContext.descriptor_ref))throw Error('FRIDAY_GENERATION_CURRENT_DRIFT')
      const ownerPath=path.join(root,selection.ownerDirectory,'latest.json'),owner=read(ownerPath)
      const oldHistory=owner.model_usage_history??[],newHistory=value.model_usage_history??[]
      if(!isDeepStrictEqual(oldHistory,newHistory.slice(0,oldHistory.length)))throw Error('FRIDAY_GENERATION_ACCOUNTING_DRIFT')
      const accounting={...owner,status:'GENERATION_SELECTED',formal:false,model_usage_history:newHistory,selected_generation_ref:selection.descriptor_ref}
      for(const key of ['pending_model_launch','active_child','model_usage_history_incomplete']){if(value[key]!==undefined)accounting[key]=value[key];else delete accounting[key]}
      atomic(ownerPath,accounting)
    }
    const effect=()=>atomic(file,companionRole?{...value,schema_version:'friday-companion-card/v1',role:companionRole}:researchOnly?{...value,schema_version:RESEARCH_CARD_SCHEMA,role:RESEARCH_CARD_ROLE,status:value.status==='CARDS_VERIFIED'?'RESEARCH_CARD_SCOPE_VERIFIED':value.status}:value)
    return sourceContext ? consumeCalendarSourceBindingLeaf({podcastDir:root,handle:sourceContext.handle,
      effect:fresh=>{sourceContext.handle=fresh;return effect()}}) : effect()
  }
  const inspectSets=(root,contract)=>inspectCardSets(root,contract).filter(s=>!scopeOnly||s.role===scopeRole)
  const root = path.resolve(podcastDir)
  if(futureFriday&&researchOnly)carouselEquivalenceApi ??= await import('./lib/friday-release-equivalence.mjs')
  const rescue = rescueAuthority === null ? null
    : (await import('./lib/ep64-card-rescue-authority.mjs')).requireEp64CardAuthority(rescueAuthority, root)
  if (rescue && (episodeArg !== 'ep64' || check || verifyReviewedOnly)) throw Error('EP64_RESCUE_CAPABILITY_SCOPE')
  const reviewedRepair = reviewedRepairAuthority === null ? null
    : (await import('./lib/ep64-reviewed-repair-authority.mjs')).requireEp64ReviewedRepairAuthority(reviewedRepairAuthority, root)
  if (reviewedRepair && (rescue || episodeArg !== 'ep64' || check || !verifyReviewedOnly)) throw Error('EP64_REVIEWED_REPAIR_CAPABILITY_SCOPE')
  const producerIsBusy = () => rescue || reviewedRepair ? ((rescue ?? reviewedRepair).assertCurrent(), false) : producerBusy(root)
  workspaceRoot ??= resolveWorkspaceRoot(root)
  if (verifyReviewedOnly && (check || !/^ep\d+$/.test(episodeArg))) throw new Error('verify-reviewed 需要明確 ep<N>，不可與 --check 併用')
  const diskSpaceCheck = diskSpace ?? (() => diskSpaceSnapshot(
    [root, scratchTempDir()], Number(process.env.PODCAST_CARD_MIN_FREE_BYTES ?? DEFAULT_MIN_FREE_BYTES),
  ))
  const current = loadEpisodeContract({ podcastDir: root, episodeArg })
  if(calendarSourceHandle) {
    const fresh=refreshCalendarSourceBinding({podcastDir:root,handle:calendarSourceHandle})
    if(fresh.data.registry_identity.episode!==current.episodeArg||fresh.data.B.selection_date!==current.registry.air_date
      ||fresh.data.B.purpose!=='FORWARD_ISSUANCE')throw Error('calendar source binding does not match card target')
    sourceContext={handle:fresh}
  }
  if(futureFriday)generationContext=resolveFridayCardGeneration(root,current.episodeArg,scopeRole)
  if(generationContext?.generation===2){
    try {
      const stateName=`${generationContext.evidenceDirectory}/latest.json`
      if(!regular(root,stateName))throw Error('FRIDAY_GENERATION_LAUNCH_OUTCOME_UNKNOWN')
      const state=read(path.join(root,stateName)),owner=read(path.join(root,generationContext.ownerDirectory,'latest.json'))
      const archive=readFridayGenerationArchive({root,episode:current.episodeArg,role:scopeRole,archiveRef:generationContext.descriptor.parent_archive_ref})
      const parent=JSON.parse(archive.read(`${generationContext.ownerDirectory}/latest.json`))
      if(!isDeepStrictEqual(state.generation_ref,generationContext.descriptor_ref)||state.generation_usage_start!==parent.model_usage_history.length
        ||!isDeepStrictEqual(owner.model_usage_history,state.model_usage_history)||!isDeepStrictEqual(state.model_usage_history?.slice(0,state.generation_usage_start),parent.model_usage_history))throw Error('FRIDAY_GENERATION_ACCOUNTING_DRIFT')
    }catch(error){return {episode:current.episodeArg,status:'REVIEW_REQUIRED',formal:false,reason:'generation_current_unverified',input_errors:[error.message],model_calls:0}}
  }
  if(researchOnly&&regular(root,`${resolveFridayCardGeneration(root,current.episodeArg,RESEARCH_CARD_ROLE).ownerDirectory}/equivalence-mode.json`))carouselEquivalenceApi ??= await import('./lib/friday-release-equivalence.mjs')
  if (hasFridayCopy(root, current.episodeArg)) {
    // Copy-only amendments have their own exact-byte dual acceptance. Re-run
    // every existing card gate; no paid redraw or stale ALREADY_VERIFIED exit.
    try {
      const copy = resolveFridayCopy({ podcastDir: root, episodeArg: current.episodeArg })
      const sets = inspectSets(root, current)
      const gates = [...cardGatesFor(current.slotType, current.episode), ...(researchOnly ? [] : ['check-ep-deliverables'])].map(gate => {
        const args = gate === 'check-ep-deliverables'
          ? [path.join(root, current.episodeArg), '--slot', current.slotType]
          : [current.episodeArg, ...(scopeOnly ? ['--research-role', scopeRole] : [])]
        const run = spawnSync(process.execPath, [path.join(root, 'tools', `${gate}.mjs`), ...args], { cwd: root, encoding: 'utf8', env: process.env })
        return { gate, code: run.status ?? 1, ...(run.status === 0 ? {} : { error: (run.stderr || run.stdout || run.error?.message || '').slice(-2500) }) }
      })
      return { episode: current.episodeArg, air_date: current.registry.air_date, slot_type: current.slotType, exception: current.registry.exception, expected_roles: current.type.required_artifact_roles.filter(role => !NON_CARD_ROLES.includes(role)), status: gates.every(g => g.code === 0) && sets.every(s => s.status === 'PRESENT_UNVERIFIED') ? 'CARDS_VERIFIED' : 'RELEASE_BLOCKED',
        amendment: copy.latest.sha256, amendment_subject: copy.latest.subject, sets, gates, model_calls: 0,
        scope: 'card-production-only; does not imply recording, Notion or publishing' }
    } catch (error) { return { episode: current.episodeArg, status: 'RELEASE_BLOCKED', error: error.message, model_calls: 0 } }
  }
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(now)
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', hourCycle: 'h23' }).format(now))
  const dayAfter = new Date(`${current.registry.air_date}T12:00:00Z`)
  dayAfter.setUTCDate(dayAfter.getUTCDate() + 1)
  // A procedural MISSED settlement cannot exist until the Friday deadline has
  // passed. Reserve the unspent card round until 02:00 on D+1, but only for a
  // real terminal file; it still must pass the indexed authority gate below.
  const lateTerminalWindow = current.slotType === 'fri' && current.episode >= 58
    && date === dayAfter.toISOString().slice(0, 10) && hour < 2
    && regular(root, `${current.episodeArg}/research-mainline-shadow-settlement.json`)
    && !regular(root, `${current.episodeArg}/research-mainline-shadow-issuance.json`)
  // A legally issued STOCK/CASH decision can arrive after the ordinary 23:00
  // card cutoff. The release lane also accepts that verified issuance through
  // D+1 02:00; keep the last unspent card round available for the same window.
  const lateIssuedCandidate = current.slotType === 'fri' && current.episode >= FIRST_GENERIC_RELEASE_EPISODE
    && ((date === current.registry.air_date && hour >= 23)
      || (date === dayAfter.toISOString().slice(0, 10) && hour < 2))
    && regular(root, `${current.episodeArg}/research-mainline-shadow-issuance.json`)
  let lateIssuedMainline = null
  if (lateIssuedCandidate) {
    try { lateIssuedMainline = inspectMainline({ podcastDir: root, now }) }
    catch (error) { lateIssuedMainline = { status: 'INPUT_BLOCKED', error: error.message } }
  }
  const lateIssuedWindow = lateIssuedCandidate && lateIssuedMainline?.status === 'ISSUED_VERIFIED'
    && verifiedMainlineForEpisode(lateIssuedMainline, current.episodeArg)
  // A release already accepted and started before the deadline is not a new
  // card-production round. Permit only that same receipt to finish after 23:00;
  // the producer still enforces its own pre-open rule for an unfinished issue.
  // Missing or malformed durable evidence falls back to the ordinary deadline.
  let inFlightReleaseResume = false
  if (current.slotType === 'fri' && current.episode >= FIRST_GENERIC_RELEASE_EPISODE) {
    try {
      const prior = read(path.join(root, jobDirectory(current.episodeArg), 'latest.json'))
      inFlightReleaseResume = Boolean(prior?.draft_acceptance
        && ['PREPARING', 'PROMOTED', 'FROZEN'].includes(releaseStage(root, current.episodeArg)))
    } catch {}
  }
  const inventory = inspectSets(root, current)
  const expectedRoles = scopeOnly ? [scopeRole] : current.type.required_artifact_roles.filter(role => !NON_CARD_ROLES.includes(role))
  const base = { episode: current.episodeArg, air_date: current.registry.air_date, slot_type: current.slotType,
    exception: current.registry.exception, expected_roles: expectedRoles,
    sets: inventory, scope: 'card-production-only; does not imply recording, Notion or publishing' }
  // R059 (Pi B4): Wednesday EP62+ cards, including every already-verified fast path,
  // need the same current air-date market projection the script is held to.
  const projection = marketProjection({ contract: current, podcastDir: root })
  if (projection.status === 'NOT_READY') return { ...base, status: 'WAITING_CARD_INPUT', model_calls: 0,
    waiting_inputs: [{ role: 'market_projection', label: '第一段市場投影', missing: projection.issues }],
    next_action: '等錄音日收盤的完整 pack＋正式榜就緒；不用前一天的窗口出卡。' }
  if (!['READY', 'NOT_APPLICABLE'].includes(projection.status)) return { ...base, status: 'INPUT_BLOCKED', model_calls: 0,
    input_errors: projection.issues, next_action: '第一段市場投影被擋；先查來源與已綁投影，不得沿用已驗卡或開新輪。' }
  if(futureFriday&&check) {
    const rejectedPath=`${jobDirectory(current.episodeArg)}/latest.json`
    const rejected=regular(root,rejectedPath)?read(path.join(root,rejectedPath)):null
    if(rejected?.terminal_review_pair) {
      try {
        const {readFridayReviewPair}=await import('./lib/friday-review-pair-journal.mjs')
        const expectedPath=`${jobDirectory(current.episodeArg)}/review-pairs/attempt-${rejected.attempts}.json`
        if(rejected.terminal_review_pair.path!==expectedPath||!regular(root,expectedPath)||sha(path.join(root,expectedPath))!==rejected.terminal_review_pair.sha256)throw Error('FRIDAY_REVIEW_PAIR_REF_DRIFT')
        readFridayReviewPair(fridayOriginalPairOptions(root,current.episodeArg,scopeRole,rejected,clock()))
        return {...base,status:'REVIEW_REQUIRED',reason:'friday_original_pair_rejected',terminal_review_pair:rejected.terminal_review_pair,model_calls:0,owner:'Code（圖卡主責）'}
      }catch(error){return {...base,status:'REVIEW_REQUIRED',reason:'friday_original_pair_unverified',input_errors:[error.message],model_calls:0,owner:'Code（圖卡主責）'}}
    }
  }
  if(researchOnly) {
    const stateName=`${jobDirectory(current.episodeArg)}/latest.json`
    const state=regular(root,stateName)?scopedState(read(path.join(root,stateName))):null
    if(state?.review_protocol===CAROUSEL_PROTOCOL&&(check||state.status==='CARDS_VERIFIED')) {
      const good=carouselProtocolCurrent(root,current.episodeArg,state)
      return {...base,...state,status:good?'ALREADY_VERIFIED':'REVIEW_REQUIRED',model_calls:0,
        ...(good?{}:{reason:'carousel_complete_proof_unverified'})}
    }
  }
  if (check) {
    const state = checkStateStatus(path.join(root, jobDirectory(current.episodeArg)),path.join(root,`data/card-jobs/${current.episodeArg}`))
    if (state?.state?.last_verified_source_digest) {
      try {
        if (digest(currentReviewedSources(root, current.episodeArg, state.state)) !== state.state.last_verified_source_digest) {
          return { ...base, status: 'INPUT_CHANGED_REVIEW_REQUIRED', prior_status: state.status,
            next_action: '已驗收圖卡的來源換版；先查差異，不得靠重簽或前次 gate 失敗洗掉來源基準。' }
        }
      } catch (error) { return { ...base, status: 'INPUT_BLOCKED', input_errors: [error.message] } }
    }
    if (!state) {
      let prior = null
      try { prior = scopedState(read(path.join(root, jobDirectory(current.episodeArg), 'latest.json'))) } catch {}
      if (prior?.last_verified_source_digest && prior.status !== 'CARDS_VERIFIED') {
        try {
          const changed = digest(currentReviewedSources(root, current.episodeArg, prior)) !== prior.last_verified_source_digest
          return { ...base, status: changed ? 'INPUT_CHANGED_REVIEW_REQUIRED' : 'REVIEW_REQUIRED',
            prior_status: prior.status, previously_verified: true,
            next_action: changed
              ? '已驗收圖卡的來源換版；先查差異，不得把中斷重驗視為從未驗收。'
              : '圖卡曾驗收，但後續重驗中斷；核對當版圖、雙方簽名及四個 gate，不重買模型。' }
        } catch (error) { return { ...base, status: 'INPUT_BLOCKED', input_errors: [error.message] } }
      }
      if (prior?.status === 'CARDS_VERIFIED') {
      try {
          const currentSources = currentReviewedSources(root, current.episodeArg, prior)
          const sourceDigest = digest(currentSources)
          const outputs = cardHashes(root, current.episodeArg, inventory.map(s => s.role))
          const subject = digest(outputs)
          const unchanged = prior.input_sha256 === sha(path.join(root, current.episodeArg, 'cowork/brief.research.json'))
            && digest(prior.source_sha256) === sourceDigest && digest(prior.output_sha256) === subject
            && inventory.every(s => s.status === 'PRESENT_UNVERIFIED')
            && (current.slotType !== 'fri' || current.episode < FIRST_GENERIC_RELEASE_EPISODE || ((fullContinuation||companionRole) && releaseEvidenceSame(root,current.episodeArg,prior))
              || (releaseEvidenceSame(root, current.episodeArg, prior)
                && releaseCompleted(root, current.episodeArg, prior.review_paths)
                && releaseProvenanceSame(root, current.episodeArg, prior)))
            && (prior.review_protocol==='friday-final-candidate/v1' ? companionProtocolCurrent(root,current.episodeArg,prior)
              : prior.review_paths?.length === 2 && prior.review_paths.every(p => regular(root, p)
                && signedReview(path.join(root, p), subject, sourceDigest, sourceBoundReview(current.episodeArg))))
          if (unchanged) return { ...base, status: 'ALREADY_VERIFIED', verified_at: prior.finished_at,
            ...(prior.process_settlement ? { process_settlement: prior.process_settlement } : {}) }
          const lastVerified = prior.last_verified_source_digest ?? digest(prior.source_sha256)
          return { ...base, status: lastVerified !== sourceDigest ? 'INPUT_CHANGED_REVIEW_REQUIRED' : 'OUTPUT_CHANGED_REVIEW_REQUIRED',
            next_action: '已驗收回執與當版圖卡或來源不符；先查差異，不得當新卡直接放行。' }
      } catch (error) { return { ...base, status: 'REVIEW_REQUIRED', input_errors: [`已驗收回執無法複核：${error.message}`] } }
      }
    }
    if (current.registry.status === 'published' && current.episode >= 58 && !state) {
      return { ...base, status: 'REPAIR_REQUIRED', reason: 'published_episode_cards_unverified',
        next_action: '已發布集缺當版三組圖卡驗收；rollover 後仍列為欠件，不回報 NOT_DUE，也不自動買模型輪次。' }
    }
    if (Number(current.episodeArg.slice(2)) >= 59
      && !regular(root, `${current.episodeArg}/cowork/staged/research-pack.md`)
      && recordedBeforeCardInput(root, current.episodeArg)) {
      return { ...base, ...missingResearchCardInput(root, current.episodeArg),
        ...(state ? { prior_status: state.status } : {}) }
    }
    const editorialIssues = regular(root, `${current.episodeArg}/cowork/staged/research-pack.md`)
      ? editorialCardInputIssues(root, current.episodeArg) : []
    if (editorialIssues.length && !['RUNNING', 'PROCESS_WAITING'].includes(state?.status)) {
      return { ...base, ...editorialCardInputStatus(root, current.episodeArg, editorialIssues),
        ...(state ? { prior_status: state.status } : {}) }
    }
    const waitingAuthority = current.slotType === 'fri' && current.episode >= 58
      ? inventory.find(s => s.role === 'friday_carousel' && s.input_missing?.length) : null
    if (waitingAuthority && !['RUNNING', 'PROCESS_WAITING'].includes(state?.status)) {
      return { ...base, status: 'WAITING_CARD_INPUT',
        ...(state ? { prior_status: state.status } : {}),
        waiting_inputs: [{ role: waitingAuthority.role, label: waitingAuthority.label, missing: waitingAuthority.input_missing.map(p => `${current.episodeArg}/${p}`) }],
        next_action: `下週族群表態來源尚未正式核對：${waitingAuthority.input_missing.join('、')}。四張圖片若已存在也只是草稿；先補來源，原有互審退件／額度紀錄保留。`,
      }
    }
    // A post-deadline, indexed MISSED_ISSUANCE can unblock the blank Q1 card,
    // but it cannot turn old pixels or a stale WAITING receipt into approval.
    // Verify the registered exact bytes; a loose settlement file is not authority.
    if (state?.status === 'WAITING_CARD_INPUT' && !waitingAuthority
      && current.slotType === 'fri' && current.episode >= 58) {
      try {
        const index = read(path.join(root, 'data/strategy-evaluation/research-mainline-shadow-index.json'))
        const entry = resolveResearchMainlineEntry({ episode: current.episodeArg, index })
        if (entry?.issuance_ref) return { ...base, status: 'REVIEW_REQUIRED', prior_status: state.status,
          next_action: '正式 index 已登記 issuance；圖卡草稿仍須核對該筆 exact ref、雙方當版審核與四個 gate。' }
        const verified = loadVerifiedProcessTerminal({ podcastDir: root, episode: current.episodeArg, entry })
        const finalizationError = fridayFinalizationInputError(root, current.episodeArg)
        if (finalizationError) throw Error(finalizationError)
        const complete = inventory.every(set => set.status === 'PRESENT_UNVERIFIED')
        return { ...base, status: complete ? 'REVIEW_REQUIRED' : 'REPAIR_REQUIRED',
          prior_status: state.status, process_settlement: verified.settlement.status,
          next_action: complete
            ? '漏發已登記，不是事前 CASH。圖卡草稿仍須依當版來源與像素完成雙方互審及所有 gate；不得宣稱已可發布。'
            : '漏發已登記，不是事前 CASH。補齊各組卡面，再依當版來源與像素完成雙方互審及所有 gate。' }
      } catch (error) {
        return { ...base, status: 'INPUT_BLOCKED', prior_status: state.status,
          input_errors: [`研究主線漏發授權無法核對：${error.message}`],
          next_action: 'Code 查正式 index、settlement、finalization 的 exact bytes；不得把單一檔案存在視為 Q1 授權。' }
      }
    }
    if (state) return { ...base, status: state.status,
      ...(state.state?.next_action ? { next_action: state.state.next_action } : {}),
      ...(state.state?.input_errors ? { input_errors: state.state.input_errors } : {}),
      ...(state.stale_running ? { stale_running: true } : {}), ...(state.state_invalid ? { state_invalid: true } : {}) }
    return { ...base, status: inventory.every(s => s.status === 'PRESENT_UNVERIFIED') ? 'PRESENT_UNVERIFIED' : 'INCOMPLETE' }
  }
  if (current.episode < 55 || !['planned', 'in_production', 'published'].includes(current.registry.status)
    || (verifyReviewedOnly && (current.registry.air_date > date
      || (current.registry.air_date === date && hour < 23)))) return { ...base, status: 'NOT_DUE' }
  if (!futureFriday && !verifyReviewedOnly && (current.registry.air_date > date
    || (current.registry.air_date === date && hour < 15))) return { ...base, status: 'NOT_DUE' }
  if (!verifyReviewedOnly && !rescue && !lateTerminalWindow && !lateIssuedWindow && !inFlightReleaseResume && (current.registry.air_date < date
    || (current.registry.air_date === date && hour >= 23))) {
    const jobDir = path.join(root, jobDirectory(current.episodeArg))
    let prior = null
    try { prior = scopedState(read(path.join(jobDir, 'latest.json'))) } catch {}
    let stillVerified = false
    let verifiedSourceChanged = false
    try {
      const hashes = cardHashes(root, current.episodeArg, inventory.map(s => s.role))
      const sourceDigest = digest(currentReviewedSources(root, current.episodeArg, prior))
      const lastVerified = prior?.last_verified_source_digest
        ?? (prior?.status === 'CARDS_VERIFIED' && prior.source_sha256 ? digest(prior.source_sha256) : null)
      verifiedSourceChanged = Boolean(lastVerified && lastVerified !== sourceDigest)
      stillVerified = prior?.status === 'CARDS_VERIFIED'
        && inventory.every(s => s.status === 'PRESENT_UNVERIFIED')
        && (current.slotType !== 'fri' || current.episode < FIRST_GENERIC_RELEASE_EPISODE || ((fullContinuation||companionRole) && releaseEvidenceSame(root,current.episodeArg,prior))
          || (releaseEvidenceSame(root, current.episodeArg, prior)
            && releaseCompleted(root, current.episodeArg, prior.review_paths)
            && releaseProvenanceSame(root, current.episodeArg, prior)))
        && prior.input_sha256 === sha(path.join(root, current.episodeArg, 'cowork/brief.research.json'))
        && digest(prior.source_sha256) === sourceDigest
        && digest(prior.output_sha256) === digest(hashes)
        && Array.isArray(prior.review_paths) && prior.review_paths.length === 2
        && prior.review_paths.every(p => regular(root, p)
          && signedReview(path.join(root, p), digest(hashes), sourceDigest, sourceBoundReview(current.episodeArg)))
    } catch {}
    if (stillVerified) return { ...base, status: 'ALREADY_VERIFIED', verified_at: prior.finished_at,
      ...(prior.process_settlement ? { process_settlement: prior.process_settlement } : {}) }
    if (verifiedSourceChanged) return { ...base, status: 'INPUT_CHANGED_REVIEW_REQUIRED',
      prior_status: prior?.status ?? null,
      next_action: '已驗收圖卡的來源換版；先核對來源差異與雙方原審查結論，不得只重簽舊圖或宣稱從未驗收。' }
    if (prior?.last_verified_source_digest) return { ...base, status: 'REVIEW_REQUIRED',
      prior_status: prior.status, previously_verified: true,
      next_action: '圖卡曾驗收，但當版重驗未通過或中斷；核對圖、雙方簽名與四個 gate，不得宣稱從未驗收或自動重買模型。' }
    return { ...base, status: 'REPAIR_REQUIRED', reason: 'card_deadline_passed_unverified',
      prior_status: prior?.status ?? null,
      ...(lateIssuedCandidate && !lateIssuedWindow ? { input_errors: [
        `同集 issuance 已存在但未通過完整研究主線預檢：${lateIssuedMainline?.error ?? lateIssuedMainline?.status ?? 'UNAVAILABLE'}`] } : {}),
      next_action: `${lateIssuedCandidate && !lateIssuedWindow ? '先核對 canonical index 與 issuance exact bytes；檔案存在不是已發行。' : ''}本集播出日 ${current.registry.air_date} 圖卡窗口已過，但 ${inventory.map(s => `${s.label} ${s.images}/${s.required_images}`).join('、')} 尚無當版雙簽＋四 gate 的完成回執；不得靜默當 NOT_DUE。補齊後由 Code 執行 --verify-reviewed ${current.episodeArg}，不重買模型。` }
  }
  const ep = current.episodeArg
  try {
    if (!scopeOnly) {
      fs.lstatSync(path.join(root, ep, AUTHOR_TRANSACTION_RELATIVE))
      if (!rescue && !reviewedRepair) return { ...base, status: 'AUTHOR_TRANSACTION_BLOCKED' }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') return { ...base, status: 'AUTHOR_TRANSACTION_BLOCKED', error: error.message }
  }
  try {
    if (!scopeOnly) fs.lstatSync(path.join(root, ep, 'cowork/inbox-transaction.json'))
    else throw Object.assign(new Error(), { code: 'ENOENT' })
    return { ...base, status: 'INBOX_TRANSACTION_BLOCKED' }
  } catch (error) {
    if (error.code !== 'ENOENT') return { ...base, status: 'INBOX_TRANSACTION_BLOCKED', error: error.message }
  }
  const briefPath = path.join(root, ep, 'cowork/brief.research.json')
  if (!regular(path.join(root, ep), 'cowork/brief.research.json')) return { ...base, status: 'WAITING_RAW_DATA' }
  if (verifyReviewedOnly && Number(ep.slice(2)) < 58) {
    return { ...base, status: 'INPUT_BLOCKED', input_errors: ['逾時唯驗收只支援 EP58 起有 source-freeze 的集數'] }
  }
  if (verifyReviewedOnly && !hasBoundSourceFreeze({ podcastDir: root, episode: ep })) {
    return { ...base, status: 'INPUT_BLOCKED', input_errors: ['已消費 research brief 缺 source-freeze；不可在播出日後重建或跳過版本證據'] }
  }
  let boundResearchVerification = null
  if (verifyReviewedOnly || scopeOnly) {
    try {
      boundResearchVerification = await verifyBoundCardResearchInputs(root, ep, verifySelectionReport)
    } catch (error) {
      return { ...base, status: 'INPUT_BLOCKED', input_errors: [error.message],
        next_action: '已消費 research brief 的原料與當版不符；不得靠重簽卡圖來源解鎖。' }
    }
  }
  // Delivery legitimately creates canonical manuscript paths forbidden to the
  // original author brief. Keep validating the exact sealed research inputs,
  // not the author's pre-adoption output baseline, for this same research lane.
  const adoptedResearchContinuation = researchOnly && boundResearchVerification
    && !present(root, `${ep}/${AUTHOR_TRANSACTION_RELATIVE}`)
    && inspectDeliveryEvidence(root, ep, {marketProjection:resolveWednesdayMarketProjection})?.ok === true
  if (adoptedResearchContinuation) verifyResearchCardCompletion(root, ep)
  // Both weekly card sets need the current research verdict; Tuesday's
  // scorecard may render independently, but this episode card worker must not
  // start its Wednesday sector board from a pre-research placeholder.
  if (!regular(path.join(root, ep), 'cowork/staged/research-pack.md')) return { ...base, ...missingResearchCardInput(root, ep) }
  const editorialIssues = editorialCardInputIssues(root, ep)
  if (editorialIssues.length) return { ...base, ...editorialCardInputStatus(root, ep, editorialIssues) }
  // 有既存雙模型出卡 receipt 也仍透過下面的獨立 checker 驗，不能因檔名在就重寫。
  let jobDir = path.join(root, jobDirectory(ep))
  fs.mkdirSync(jobDir, { recursive: true })
  const previousPath = path.join(jobDir, 'latest.json')
  if (fs.existsSync(previousPath)) {
    const previous = read(previousPath)
    if (previous.active_child && groupAlive(previous.active_child.pgid)) {
      return { ...base, status: 'PROCESS_WAITING', active_child: previous.active_child,
        next_action: '前輪圖卡子程序仍存活，不啟動第二個模型；待整個 process group 消失後由下一個 tick 接續。' }
    }
  }
  const sharedJobDir = path.join(root, 'data/card-jobs', ep)
  fs.mkdirSync(sharedJobDir, {recursive:true})
  const workerLock = path.join(sharedJobDir, '.worker-lock')
  // A killed process can leave the directory lock and RUNNING receipt behind.
  // Recover only after proving its recorded PID is gone; never use mtime.
  const recovery = reconcileOrphanedCardRun({ podcastDir: root, episode: ep, now })
  if (recovery.status === 'WORKER_BUSY') return { ...base, status: 'WORKER_BUSY', owner: recovery.owner }
  try {
    fs.mkdirSync(workerLock)
  } catch (error) {
    if (error.code === 'EEXIST') return { ...base, status: 'WORKER_BUSY' }
    throw error
  }
  const writerLease = crypto.randomBytes(32).toString('hex')
  fs.writeFileSync(path.join(workerLock, 'owner.json'), JSON.stringify({ pid: process.pid, started_at: now.toISOString(), lease: writerLease }) + '\n', { mode: 0o600 })
  let statePath = path.join(jobDir, 'latest.json')
  let verifiedBeforeAttempt = null
  let inFlight = null
  try {
  const storedPrior = fs.existsSync(statePath) ? scopedState(read(statePath)) : null
  const revision = reviewedRepair?.plan.schema_version === 'ep64-reviewed-repair-revision/v1' ? readActiveRepairRevision(root) : null
  let prior = revision && revision.rows.length === 0 && storedPrior?.reviewed_repair_id === revision.predecessor.plan_sha256
    ? revisionJobPrior(storedPrior) : storedPrior
  let repairLaunchAllowed=false,repairContract=null,repairAdmission=null
  if(futureFriday&&prior?.terminal_review_pair&&generationContext.generation===1){
    try {
      if(!fridayCardsWindow({airDate:current.registry.air_date,now:clock()}).canProduce||producerIsBusy()||!diskSpaceCheck()?.ok)throw Error('FRIDAY_REPAIR_ADMISSION_RESOURCE')
      const pairOptions=fridayOriginalPairOptions(root,ep,scopeRole,prior,clock())
      const {reserveFridayRepair,consumeFridayRepair,authorizeFridayRepairLaunch}=await import('./lib/friday-repair-transaction.mjs')
      const reserved=reserveFridayRepair(pairOptions,{clock})
      const reservation=read(path.join(root,reserved.reservation_ref.path))
      repairContract=fridayRepairContract(root,ep,scopeRole,reservation)
      const prepared=prepareFridayCardGeneration({root,episode:ep,role:scopeRole,parentPairOptions:pairOptions,reservation:reserved,writerLock:writerLease})
      if(producerIsBusy()||!diskSpaceCheck()?.ok)throw Error('FRIDAY_REPAIR_ADMISSION_RESOURCE')
      const consumed=consumeFridayRepair(pairOptions,{clock})
      if(consumed.launch_allowed!==true)return {...base,status:'REVIEW_REQUIRED',reason:consumed.status,model_calls:0}
      generationContext=activateFridayCardGeneration({root,episode:ep,role:scopeRole,prepared_descriptor_ref:prepared.prepared_descriptor_ref,writerLock:writerLease})
      jobDir=path.join(root,generationContext.evidenceDirectory);statePath=path.join(jobDir,'latest.json')
      prior={attempts:0,generation_usage_start:prior.model_usage_history.length,model_usage_history:prior.model_usage_history,repair_reservation_ref:reserved.reservation_ref,repair_consume_intent_ref:consumed.consume_intent_ref}
      repairLaunchAllowed=true;repairAdmission={pairOptions,consumed,authorizeFridayRepairLaunch}
    }catch(error){
      // Admission verifies the original pair before reporting no bound defect;
      // an untyped REJECT keeps its original reason and buys no new call.
      if(error.message==='FRIDAY_REPAIR_NO_BOUND_REJECT')return {...base,status:'REVIEW_REQUIRED',reason:'friday_original_pair_rejected',terminal_review_pair:prior.terminal_review_pair,model_calls:0,owner:'Code（圖卡主責）'}
      return {...base,status:'REVIEW_REQUIRED',reason:'friday_typed_repair_not_admitted',input_errors:[error.message],model_calls:0}
    }
  }
  if(futureFriday&&generationContext.generation===2){
    if(!prior)return {...base,status:'REVIEW_REQUIRED',reason:'generation_launch_outcome_unknown',model_calls:0}
    const history=readFridayGenerationArchive({root,episode:ep,role:scopeRole,archiveRef:generationContext.descriptor.parent_archive_ref})
    const parent=JSON.parse(history.read(`${generationContext.ownerDirectory}/latest.json`))
    if(prior.generation_usage_start!==parent.model_usage_history.length||!isDeepStrictEqual(prior.model_usage_history?.slice(0,prior.generation_usage_start),parent.model_usage_history))return {...base,status:'REVIEW_REQUIRED',reason:'generation_accounting_drift',model_calls:0}
    if(!repairLaunchAllowed&&generationUsage(prior).length===0)return {...base,status:'REVIEW_REQUIRED',reason:'generation_launch_outcome_unknown',model_calls:0}
  }
  if(futureFriday&&!prior&&fs.readdirSync(jobDir).some(name=>/^(?:attempt-\d+\.log|(?:producer|reviewer|claude-review|codex-review)-\d+\.md|companion-content-[a-f0-9]+\.json)$/u.test(name)))return {...base,status:'INPUT_BLOCKED',reason:'scope_receipt_missing',model_calls:0,next_action:'scope已有模型／審核原件但latest缺失；保留原用量，不開新額度。'}
  if (!prior && fullContinuation) {
    const started = path.join(jobDir, 'continuation-started.json')
    const modelArtifacts = /^(?:attempt-\d+\.log|(?:claude|codex)-manual-draft-confirm-\d+\.md|manual-(?:claude|codex)-attested-[a-f0-9]{16}\.md|draft-acceptance(?:-manual-[a-f0-9]{16}|-\d+)\.json)$/u
    if (fs.existsSync(started) || fs.readdirSync(jobDir).some(name => modelArtifacts.test(name))) return {...base,status:'INPUT_BLOCKED',reason:'full_episode_receipt_missing',model_calls:0,
      next_action:'完整 lane 已開始但 latest 遺失；保留用量與研究匯入，恢復原收據後再續作，不重開額度。'}
    const imported=readResearchImport(root,ep)
    prior={attempts:imported.attempts,inherited_attempts:imported.attempts,model_usage_history:[],research_import_sha256:sha(path.join(root,fullCardImportPath(ep)))}
  }
  if(fullContinuation) {
    const imported=readResearchImport(root,ep)
    const spent=(prior.model_usage_history??[]).filter(x=>['claude-card-production','codex-card-review','claude-final-review'].includes(x.label)).map(x=>x.attempt).filter(Number.isInteger)
    if(!Number.isInteger(prior.attempts)||prior.attempts<Math.max(imported.attempts,...spent)||prior.attempts>roundLimit||prior.inherited_attempts!==imported.attempts)return {...base,status:'INPUT_BLOCKED',reason:'full_episode_budget_drift',model_calls:0}
  }
  if (!prior && researchOnly && regular(root, `data/card-jobs/${ep}/latest.json`)) {
    const inherited = read(path.join(root, `data/card-jobs/${ep}/latest.json`))
    prior = { attempts: inherited.attempts ?? 0, inherited_attempts: inherited.attempts ?? 0, model_usage_history: [],
      legacy_accounting_ref: {path:`data/card-jobs/${ep}/latest.json`,sha256:sha(path.join(root, `data/card-jobs/${ep}/latest.json`))} }
  }
  if ((scopeOnly || fullContinuation) && prior?.pending_model_launch && !prior.active_child) {
    return {...base,status:'REVIEW_REQUIRED',reason:'model_launch_outcome_unknown',model_calls:0,
      next_action:'前次模型啟動尚無 child 身分或 terminal receipt；先核對原 launcher／程序，不自動重買。'}
  }
  if (prior?.last_verified_source_digest || prior?.status === 'CARDS_VERIFIED') verifiedBeforeAttempt = prior
  if (prior?.status === 'FINAL_DISPUTED') {
    return { ...prior, ...base, status: 'FINAL_DISPUTED',
      next_action: prior.next_action ?? '升格後有具名覆核退件；來源暫時故障不得洗掉爭議，須人工跨模型處理。' }
  }
  if (current.slotType === 'fri' && current.episode >= FIRST_GENERIC_RELEASE_EPISODE
    && !fullContinuation && !companionRole && releaseStage(root, ep) && !prior?.draft_acceptance) {
    return { ...base, status: 'RELEASE_BLOCKED',
      next_action: '發行 canonical 已開始寫入，但當集接受收據遺失；不重畫、不覆寫，先恢復原回執或人工查明。' }
  }
  if (verifyReviewedOnly && current.slotType === 'fri' && producerIsBusy()) {
    return { ...base, status: 'WAITING_CARD_INPUT',
      next_action: 'release producer 仍持鎖；待原料交易結束，再驗既有卡圖，不呼叫模型。' }
  }
  if (prior?.active_child && groupAlive(prior.active_child.pgid)) {
    return { ...base, status: 'PROCESS_WAITING', active_child: prior.active_child,
      next_action: '前輪圖卡子程序仍存活，不啟動第二個模型；待整個 process group 消失後由下一個 tick 接續。' }
  }
  let carouselReviewOnce=false
  if(futureFriday&&researchOnly&&!reviewedRepair&&hasFridayCopy(root,ep))return {...base,status:'INPUT_BLOCKED',reason:'carousel_future_copy_requires_original_protocol',model_calls:0}
  if(researchOnly&&!reviewedRepair&&!hasFridayCopy(root,ep)
    &&(futureFriday||regular(root,`${generationContext?.ownerDirectory??path.relative(root,jobDir)}/equivalence-mode.json`))) {
    const modePath=`${generationContext?.ownerDirectory??path.relative(root,jobDir)}/equivalence-mode.json`
    if(regular(root,modePath)) {
      const mode=read(path.join(root,modePath)),history=fridayCarouselPaidHistory(root,ep)
      const canonical=new Set(['frozen-calls.json','forecast-contracts.json','published-calls.json',RELEASE_RECEIPT].map(name=>`${ep}/${name}`))
      const external=history.filter(name=>!name.startsWith(`${generationContext?.ownerDirectory??path.relative(root,jobDir)}/`)&&!(prior?.draft_acceptance&&canonical.has(name)))
      if(external.length||(!repairLaunchAllowed&&prior?.review_protocol===CAROUSEL_PROTOCOL&&(
        !Array.isArray(prior.model_usage_history)||((prior.attempts??0)===0&&history.length>0)
        ||((prior.attempts??0)>0&&!prior.carousel_production_started&&!prior.model_usage_history.some(row=>row.label==='claude-card-production')))))return {...base,status:'INPUT_BLOCKED',reason:'carousel_mode_history_drift',model_calls:0}
      if(mode.schema_version!=='friday-equivalence-mode/v1'||mode.episode!==ep||mode.evidence_mode!=='deterministic-equivalence-v1'
        || !Number.isFinite(Date.parse(mode.selected_at)) || Date.parse(mode.selected_at)>clock().getTime() || (prior?.review_protocol&&prior.review_protocol!==CAROUSEL_PROTOCOL)
        || (!repairLaunchAllowed&&prior?.review_protocol!==CAROUSEL_PROTOCOL&&fridayCarouselPaidHistory(root,ep).length))return {...base,status:'INPUT_BLOCKED',reason:'carousel_mode_drift',model_calls:0}
      carouselReviewOnce=true
    } else if(!prior?.review_protocol && fridayCarouselPaidHistory(root,ep).length===0) {
      if(!fridayCardsWindow({airDate:current.registry.air_date,now:clock()}).canProduce)return {...base,status:'REVIEW_REQUIRED',reason:'friday_commit_deadline_reached',model_calls:0}
      const {writeFridayArchiveOnce}=await import('./lib/friday-signed-draft.mjs')
      writeFridayArchiveOnce(root,modePath,Buffer.from(JSON.stringify({schema_version:'friday-equivalence-mode/v1',episode:ep,evidence_mode:'deterministic-equivalence-v1',selected_at:clock().toISOString()},null,2)+'\n'))
      carouselReviewOnce=true
    } else return {...base,status:'INPUT_BLOCKED',reason:'carousel_paid_history_requires_original_mode',model_calls:0}
  }
  const inputSha = sha(briefPath)
  let sourceHashes
  try { sourceHashes = currentSources(root, ep) } catch (error) {
    const message = `卡片來源快照無法驗證：${error.message}`
    if (prior?.status === 'INPUT_BLOCKED' && prior.input_sha256 === inputSha
      && prior.input_errors?.length === 1 && prior.input_errors[0] === message) {
      return { ...prior, ...base, unchanged_blocker: true, rechecked_at: now.toISOString() }
    }
    const blocked = { ...base, ...(futureFriday?Object.fromEntries(['review_protocol','candidate_manifest','candidate_manifest_sha256','candidate_source_digest','candidate_output_sha256','candidate_qa_scope_sha256','promotion_ledger','promotion_ledger_sha256','companion_render_checkpoint','draft_archive','draft_evidence_sha256','equivalence_input','carousel_production_complete','carousel_production_started','carousel_capture_checkpoint','carousel_capture_recovery_only'].filter(k=>prior?.[k]!==undefined).map(k=>[k,prior[k]])):{}), input_sha256: inputSha, attempts: prior?.attempts ?? 0,
      ...(prior?.effective_policy_ref ? { effective_policy_ref: prior.effective_policy_ref } : {}),
      ...(prior?.draft_acceptance ? { draft_acceptance: prior.draft_acceptance } : {}),
      ...(prior?.draft_review_paths ? { draft_review_paths: prior.draft_review_paths } : {}),
      ...(reviewedRepair ? { reviewed_repair_id: reviewedRepair.renderProofRepairId ?? reviewedRepair.id } : prior?.reviewed_repair_id ? { reviewed_repair_id: prior.reviewed_repair_id } : {}),
    ...(reviewedRepair?.renderProofSha ? { reviewed_repair_render_proof_sha256: reviewedRepair.renderProofSha }
      : prior?.reviewed_repair_render_proof_sha256 ? { reviewed_repair_render_proof_sha256: prior.reviewed_repair_render_proof_sha256 } : {}),
      ...(prior?.draft_review_provenance ? {draft_review_provenance:prior.draft_review_provenance} : {}),
    ...(prior?.release_attestation_provenance ? { release_attestation_provenance: prior.release_attestation_provenance } : {}),
      ...(prior?.release_attestation_launches ? { release_attestation_launches: prior.release_attestation_launches } : {}),
      ...(prior?.manual_draft_confirm_origin_repair_id ? { manual_draft_confirm_origin_repair_id: prior.manual_draft_confirm_origin_repair_id } : {}),
    ...(prior?.manual_draft_confirm_provenance ? { manual_draft_confirm_provenance: prior.manual_draft_confirm_provenance } : {}),
      ...(prior?.manual_draft_confirm_launches ? { manual_draft_confirm_launches: prior.manual_draft_confirm_launches } : {}),
      ...(prior?.manual_draft_confirm_binding ? { manual_draft_confirm_binding: prior.manual_draft_confirm_binding } : {}),
      ...(prior?.reason === 'manual_draft_confirmation_rejected' ? { reason: prior.reason } : {}),
      ...(futureFriday&&prior?.rejected_review_sha256?{rejected_review_sha256:prior.rejected_review_sha256}:{}),
      ...(futureFriday&&prior?.terminal_review_pair?{terminal_review_pair:prior.terminal_review_pair}:{}),
      ...(Number.isInteger(prior?.manual_draft_confirm_total_launches)
        ? { manual_draft_confirm_total_launches: prior.manual_draft_confirm_total_launches } : {}),
      ...(prior?.model_usage_history ? { model_usage_history: prior.model_usage_history } : {}),
      ...(prior?.model_usage_history_incomplete ? { model_usage_history_incomplete: true } : {}),
      ...(prior?.review_paths ? { review_paths: prior.review_paths } : {}),
      ...(prior?.source_sha256 ? { source_sha256: prior.source_sha256 } : {}),
      ...(prior?.pre_release_source_sha256 ? { pre_release_source_sha256: prior.pre_release_source_sha256 } : {}),
      ...(prior?.process_settlement ? { process_settlement: prior.process_settlement } : {}),
      ...(prior?.verified_evidence_sha256 ? { verified_evidence_sha256: prior.verified_evidence_sha256 } : {}),
      ...(prior?.last_verified_source_digest || prior?.status === 'CARDS_VERIFIED'
        ? { last_verified_source_digest: prior.last_verified_source_digest ?? digest(prior.source_sha256) } : {}),
      ...(prior?.repaired_from || verifyReviewedOnly ? { repaired_from: prior?.repaired_from ?? firstRepair(prior) } : {}),
      status: 'INPUT_BLOCKED', input_errors: [message], input_error_count: 1,
      next_action: 'Code 修復或核對當集方法快照；不重綁已消費 brief，不啟動圖卡模型。' }
    persistState(statePath, blocked)
    return blocked
  }
  let sourceDigest = digest(sourceHashes)
  const candidateReviewOnce = Boolean(companionRole && futureFriday && (prior?.review_protocol === 'friday-final-candidate/v1' || (!prior?.review_protocol && !(prior?.attempts > 0))))
  if(companionRole&&prior?.review_protocol==='friday-final-candidate/v1'&&prior.status==='CARDS_VERIFIED') {
    const same=digest(prior.source_sha256)===sourceDigest&&digest(prior.output_sha256)===cardSubject(root,ep,[companionRole])
      &&companionProtocolCurrent(root,ep,prior)&&releaseEvidenceSame(root,ep,prior)
    return {...prior,...base,status:same?'ALREADY_VERIFIED':'REVIEW_REQUIRED',model_calls:0,
      ...(same?{}:{reason:'verified_candidate_evidence_changed'})}
  }
  if(companionRole&&prior?.status==='COMPANION_PROMOTION_REQUIRED'&&prior.review_protocol!=='friday-final-candidate/v1') {
    const sameSource=digest(prior.source_sha256)===sourceDigest
    const sameOutput=digest(prior.output_sha256)===cardSubject(root,ep,[companionRole])
    return {...prior,...base,status:!sameSource?'INPUT_CHANGED_REVIEW_REQUIRED':!sameOutput?'OUTPUT_CHANGED_REVIEW_REQUIRED':prior.status,model_calls:0}
  }
  const sourcesSame = prior?.source_sha256 && digest(prior.source_sha256) === digest(sourceHashes)
  const verifiedDigest = prior?.last_verified_source_digest
    ?? (prior?.status === 'CARDS_VERIFIED' && prior.source_sha256 ? digest(prior.source_sha256) : null)
  if (verifiedDigest && verifiedDigest !== sourceDigest
    && (verifyReviewedOnly || prior?.status !== 'CARDS_VERIFIED')) {
    return { ...base, status: 'INPUT_CHANGED_REVIEW_REQUIRED',
      next_action: '圖卡已驗收後來源又變動；重簽不等於可重綁。先跨模型核對差異，不得直接把舊集改認新來源。' }
  }
  // A blocked brief may stay unchanged across many ten-minute ticks. Recheck
  // the actual current brief (including builder/code changes), but do not
  // spawn another checker or append the same failure to a new attempt log.
  // A changed brief, source, or error set takes the normal path below.
  if (!verifyReviewedOnly && !adoptedResearchContinuation && prior?.status === 'INPUT_BLOCKED' && !prior.active_child && prior.input_sha256 === inputSha && sourcesSame
    && Array.isArray(prior.input_errors) && prior.input_errors.length > 0) {
    try {
      const { checkCoworkBrief } = await import('./check-cowork-brief.mjs')
      const current = checkCoworkBrief({ podcastDir: root, episodeArg: ep, phase: 'research' })
      if (!current.ok && digest(current.errors) === digest(prior.input_errors)) {
        return { ...prior, ...base, unchanged_blocker: true, rechecked_at: now.toISOString() }
      }
    } catch {
      // A checker exception is new evidence; let the normal path record it.
    }
  }
  let attempt = (prior?.attempts ?? 0) + 1
  const result = { ...base, ...(generationContext?.generation===2?{generation_ref:generationContext.descriptor_ref,generation_usage_start:prior.generation_usage_start,repair_reservation_ref:prior.repair_reservation_ref,repair_consume_intent_ref:prior.repair_consume_intent_ref}:{}), ...(companionRole?{friday_scope_role:companionRole}:{}), ...(candidateReviewOnce?{review_protocol:'friday-final-candidate/v1'}:{}), ...(carouselReviewOnce?{review_protocol:CAROUSEL_PROTOCOL,...Object.fromEntries(['draft_archive','draft_evidence_sha256','equivalence_input','carousel_production_complete','carousel_production_started','carousel_capture_checkpoint','carousel_capture_recovery_only','review_paths'].filter(k=>prior?.[k]!==undefined).map(k=>[k,prior[k]]))}:{}), ...(fullContinuation ? {inherited_attempts:prior.inherited_attempts,research_import_sha256:prior.research_import_sha256} : {}), ...(prior?.legacy_accounting_ref ? {legacy_accounting_ref:prior.legacy_accounting_ref,inherited_attempts:prior.inherited_attempts}:{}), input_sha256: inputSha, source_sha256: sourceHashes, attempts: prior?.attempts ?? 0, started_at: now.toISOString(), status: 'CHECKING_INPUT', steps: [], model_usage_history: prior?.model_usage_history ?? [],
    ...(prior?.draft_acceptance ? {draft_acceptance:prior.draft_acceptance} : {}),
    ...(candidateReviewOnce?Object.fromEntries(['candidate_manifest','candidate_manifest_sha256','candidate_source_digest','candidate_output_sha256','candidate_qa_scope_sha256','promotion_ledger','promotion_ledger_sha256','companion_render_checkpoint','generation_production_complete','generation_production_output_sha256','review_paths'].filter(k=>prior?.[k]!==undefined).map(k=>[k,prior[k]])):{}),
    ...(futureFriday&&prior?.rejected_review_sha256?{rejected_review_sha256:prior.rejected_review_sha256}:{}),
      ...(futureFriday&&prior?.terminal_review_pair?{terminal_review_pair:prior.terminal_review_pair}:{}),
    ...(prior?.draft_review_paths ? {draft_review_paths:prior.draft_review_paths} : {}),
    ...(prior?.draft_review_provenance ? {draft_review_provenance:prior.draft_review_provenance} : {}),
    ...(reviewedRepair ? { reviewed_repair_id: reviewedRepair.renderProofRepairId ?? reviewedRepair.id } : prior?.reviewed_repair_id ? { reviewed_repair_id: prior.reviewed_repair_id } : {}),
    ...(reviewedRepair?.renderProofSha ? { reviewed_repair_render_proof_sha256: reviewedRepair.renderProofSha }
      : prior?.reviewed_repair_render_proof_sha256 ? { reviewed_repair_render_proof_sha256: prior.reviewed_repair_render_proof_sha256 } : {}),
    ...(prior?.release_attestation_provenance ? { release_attestation_provenance: prior.release_attestation_provenance } : {}),
    ...(prior?.release_attestation_launches ? { release_attestation_launches: prior.release_attestation_launches } : {}),
    ...(prior?.manual_draft_confirm_origin_repair_id ? { manual_draft_confirm_origin_repair_id: prior.manual_draft_confirm_origin_repair_id } : {}),
    ...(prior?.manual_draft_confirm_provenance ? { manual_draft_confirm_provenance: prior.manual_draft_confirm_provenance } : {}),
    ...(prior?.manual_draft_confirm_launches ? { manual_draft_confirm_launches: prior.manual_draft_confirm_launches } : {}),
    ...(prior?.manual_draft_confirm_binding ? { manual_draft_confirm_binding: prior.manual_draft_confirm_binding } : {}),
    ...(Number.isInteger(prior?.manual_draft_confirm_total_launches)
      ? { manual_draft_confirm_total_launches: prior.manual_draft_confirm_total_launches } : {}),
    ...(!companionRole && current.slotType === 'fri' && current.episode >= 58
      && regular(root, 'data/strategy-evaluation/research-mainline-shadow-index.json')
      ? { effective_policy_ref: effectiveCardPolicyRef(root,
        read(path.join(root, 'data/strategy-evaluation/research-mainline-shadow-index.json')), ep) }
      : {}),
    ...(verifiedDigest ? { last_verified_source_digest: verifiedDigest } : {}),
    ...(verifiedBeforeAttempt ? { output_sha256: verifiedBeforeAttempt.output_sha256,
      review_paths: verifiedBeforeAttempt.review_paths, previously_verified_at: verifiedBeforeAttempt.finished_at } : {}),
    ...(verifyReviewedOnly ? { verification_mode: 'reviewed_postdeadline', model_calls: 0,
      bound_research_verification: boundResearchVerification,
      repaired_from: prior?.repaired_from ?? firstRepair(prior) } : {}),
    ...(prior && (prior.model_usage_history_incomplete || !Array.isArray(prior.model_usage_history)) ? { model_usage_history_incomplete: true } : {}) }
  inFlight = result
  if (prior?.active_child && MODEL_STEPS.has(prior.active_child.label)) {
    const child = prior.active_child
    const last = result.model_usage_history.at(-1)
    const alreadyRecorded = prior.status === 'PROCESS_WAITING' &&
      last?.attempt === prior.attempts && last?.label === child.label
    if (!alreadyRecorded) result.model_usage_history.push({
      attempt: prior.attempts ?? null, label: child.label ?? 'unknown-card',
      usage_status: 'missing_parent_died', duration_ms: null, usage: null,
    })
  }
  const persist = () => {
    if (fullContinuation) {
      const started = path.join(jobDir, 'continuation-started.json')
      if (!fs.existsSync(started)) fs.writeFileSync(started, JSON.stringify({episode:ep,research_import_sha256:sha(path.join(root,fullCardImportPath(ep))),started_at:now.toISOString()})+'\n',{flag:'wx',mode:0o600})
    }
    persistState(statePath, result)
  }
  persist()
  const activeLog = () => path.join(jobDir, reviewedRepair ? `reviewed-repair-${reviewedRepair.id}.log` : `attempt-${attempt}.log`)
  const exec = async (label, file, args, cwd = root, env = process.env) => {
    if(futureFriday&&MODEL_STEPS.has(label)&&!fridayCardsWindow({airDate:current.registry.air_date,now:clock()}).canProduce) {
      result.status='REVIEW_REQUIRED';result.reason='friday_model_deadline_reached';result.model_calls=result.steps.filter(s=>MODEL_STEPS.has(s.label)).length;persist()
      throw Error('FRIDAY_MODEL_DEADLINE_REACHED')
    }
    if (scopeOnly && /check-(?:card-|visual-signoff)/u.test(path.basename(args[0] ?? '')) && !args.includes('--research-role')) args = [...args, '--research-role', scopeRole]
    if (reviewedRepair) {
      reviewedRepair.assertCurrent()
      if (['claude-card-production', 'codex-card-review', 'claude-final-review'].includes(label)) throw Error('EP64_REVIEWED_REPAIR_RENDER_FORBIDDEN')
    }
    if(futureFriday&&MODEL_STEPS.has(label)){
      if(result.model_usage_history_incomplete||result.model_usage_history.some(row=>row.usage_status!=='recorded'||row.code!==0||row.group_gone!==true))throw Error('FRIDAY_MODEL_USAGE_UNSETTLED')
      if(producerIsBusy()||!diskSpaceCheck()?.ok)throw Error('FRIDAY_MODEL_RESOURCE_PENDING')
      const lockOwner=read(path.join(workerLock,'owner.json'))
      if(lockOwner.pid!==process.pid||lockOwner.lease!==writerLease)throw Error('FRIDAY_MODEL_WRITER_LOCK_DRIFT')
      if(generationContext.generation===2){
        if(!isDeepStrictEqual(resolveFridayCardGeneration(root,ep,scopeRole).descriptor_ref,generationContext.descriptor_ref))throw Error('FRIDAY_GENERATION_CURRENT_DRIFT')
        if(label==='claude-card-production'&&!repairLaunchAllowed)throw Error('FRIDAY_REPAIR_LAUNCH_OUTCOME_UNKNOWN')
        if(result.pending_model_launch||result.active_child||result.model_usage_history_incomplete)throw Error('FRIDAY_REPAIR_UNSETTLED')
        if(label==='claude-card-production'){repairAdmission.authorizeFridayRepairLaunch(repairAdmission.pairOptions,repairAdmission.consumed,{clock,writerLock:writerLease});repairLaunchAllowed=false}
      }
    }
    const log = activeLog()
    const offset = fs.existsSync(log) ? fs.statSync(log).size : 0
    const started = Date.now()
    if ((scopeOnly || fullContinuation) && MODEL_STEPS.has(label)) { result.pending_model_launch = {label,attempt,started_at:new Date().toISOString()}; persist() }
    let draftLaunch = null
    if (scopeOnly && ['claude-card-production', 'claude-card-review', 'codex-card-review', 'claude-final-review'].includes(label) && !((candidateReviewOnce||carouselReviewOnce) && label === 'claude-card-production')) {
      const name = ['claude-card-production','claude-card-review'].includes(label) ? 'claude-review' : label === 'codex-card-review' ? 'codex-review' : 'claude-final-review'
      const relative = path.relative(root, path.join(jobDir, `${name}-${attempt}.md`))
      const nonce = crypto.randomBytes(16).toString('hex')
      draftLaunch = { relative, nonce, before: regular(root,relative) ? sha(path.join(root,relative)) : null }
      result.draft_review_provenance ??= {}
      result.draft_review_provenance[relative] = { nonce, launcher_code: null, review_sha256: null }
      fs.appendFileSync(args.at(-1), futureFriday ? `\n完成本次獨立核對後，ACCEPT或REJECT都必須在自己的原文附唯一 CARD_REVIEW_RUN_NONCE: ${nonce}；REJECT另寫CARD_DEFECT: 檔案:定位與真缺陷，不得複製另一方簽名。\n` : `\n只在你實際看過同版 1080/240 並接受後，原文另附 CARD_REVIEW_RUN_NONCE: ${nonce}。不得複製另一方簽名。\n`)
      persist()
    }
    const response = await runner(file, args, { cwd, log, env: { ...env, JCV_CARD_WRITER_LEASE: writerLease },
      ...(sourceContext?{startGuard:start=>consumeCalendarSourceBindingLeaf({podcastDir:root,handle:sourceContext.handle,
        effect:fresh=>{sourceContext.handle=fresh;return start()}})}:{}),
      onSpawn: child => { result.active_child = { ...child, label }; persist() } })
    if (draftLaunch) {
      const {relative,nonce,before} = draftLaunch
      const actual = regular(root,relative) ? sha(path.join(root,relative)) : null
      if (response.code === 0 && (!(candidateReviewOnce||carouselReviewOnce)||response.group_gone===true) && actual && actual !== before
        && singleLine(fs.readFileSync(path.join(root,relative),'utf8'),'CARD_REVIEW_RUN_NONCE') === nonce) {
        const original={ nonce, launcher_code: 0, review_sha256: actual, ...(candidateReviewOnce?{group_gone:true}:{}) }
        if(carouselReviewOnce) {
          const provider=label==='codex-card-review'?'codex':'claude'
          const findings_path=path.relative(root,path.join(jobDir,`${provider}-findings-${attempt}.json`))
          const launchBytes=fs.existsSync(log)?fs.readFileSync(log).subarray(offset):Buffer.alloc(0)
          const launcherPath=path.relative(root,path.join(jobDir,`${provider}-review-launcher-${attempt}.log`))
          const {writeFridayArchiveOnce}=await import('./lib/friday-signed-draft.mjs')
          if(launchBytes.length)writeFridayArchiveOnce(root,launcherPath,launchBytes)
          Object.assign(original,{provider,launcher_sha256:crypto.createHash('sha256').update(launchBytes).digest('hex'),findings_path,
            findings_sha256:regular(root,findings_path)?sha(path.join(root,findings_path)):null,started_at:new Date(started).toISOString(),
            finished_at:new Date().toISOString(),candidate_evidence_sha256:result.draft_evidence_sha256})
        }
        if(candidateReviewOnce) {
          const provider=label==='codex-card-review'?'codex':'claude'
          const findings_path=path.relative(root,path.join(jobDir,`${provider}-findings-${attempt}.json`))
          if(regular(root,findings_path)) {
            const findings_sha256=sha(path.join(root,findings_path))
            const text=fs.readFileSync(path.join(root,relative),'utf8')
            if(singleLine(text,'CARD_HUMAN_FINDINGS_SHA256')===findings_sha256) {
              Object.assign(original,{provider,findings_path,findings_sha256,candidate_manifest_sha256:result.candidate_manifest_sha256,
                started_at:new Date(started).toISOString(),finished_at:new Date().toISOString()})
              const launchBytes=fs.existsSync(log)?fs.readFileSync(log).subarray(offset):Buffer.alloc(0)
              if(launchBytes.length) {
                const launcher_path=path.relative(root,path.join(jobDir,`${provider}-review-launcher-${attempt}.log`))
                fs.writeFileSync(path.join(root,launcher_path),launchBytes,{flag:'wx',mode:0o600})
                original.launcher_path=launcher_path;original.launcher_sha256=crypto.createHash('sha256').update(launchBytes).digest('hex')
              }
            }
          }
        }
        result.draft_review_provenance[relative] = original
      }
      persist()
    }
    const durationMs = Date.now() - started
    const logSlice = MODEL_STEPS.has(label) ? readModelLogSlice(log, offset) : null
    const usage = logSlice ? cardModelUsage(logSlice.text, label) : null
    const usageStatus = !MODEL_STEPS.has(label) ? null : response.code === 127 && response.error
      ? 'not_started' : usage ? 'recorded' : response.code === 124 ? 'missing_killed' : 'missing_receipt'
    const step = { label, code: response.code, error: response.error ?? null, duration_ms: durationMs,
      ...(response.pgid ? { pgid: response.pgid, group_gone: response.group_gone } : {}) }
    result.steps.push(step)
    if (MODEL_STEPS.has(label)) result.model_usage_history.push({
      attempt, label, duration_ms: durationMs, usage, usage_status: usageStatus, ...((futureFriday||candidateReviewOnce||carouselReviewOnce)?{code:response.code,group_gone:response.group_gone===true}:{}),
      log_offset_start: offset, log_offset_end: logSlice.end, log_truncated: logSlice.truncated,
    })
    if (response.group_gone === false) {
      result.active_child = { pid: response.pid, pgid: response.pgid, label }
      result.status = 'PROCESS_WAITING'
      result.next_action = '前輪圖卡子程序仍存活，不啟動第二個模型；待整個 process group 消失後由下一個 tick 接續。'
      persist()
      throw Error('CARD_CHILD_PROCESS_ALIVE')
    }
    delete result.active_child
    delete result.pending_model_launch
    persist()
    // Preserve the completed call's usage before an extra integrity gate stops
    // the transaction. A post-child audit must never erase a real paid call.
    if (fullContinuation) readResearchImport(root,ep)
    await afterChild({ label, response, log, offset })
    return response.code === 0&&(!(MODEL_STEPS.has(label)&&(candidateReviewOnce||carouselReviewOnce))||response.group_gone===true)
  }
  const reviewSettled=label=>{
    const calls=generationUsage(result).filter(row=>row.attempt===attempt&&row.label===label)
    return calls.length===1&&calls[0].code===0&&calls[0].group_gone===true&&!result.pending_model_launch&&!result.active_child
  }
  const verifyGates = async () => {
    if (fullContinuation) readResearchImport(root,ep)
    let good = true
    for (const gate of companionRole?CARD_GATES:cardGatesFor(current.slotType, current.episode)) {
      if (!await exec(gate, process.execPath, [path.join(root, `tools/${gate}.mjs`), ep, ...(scopeOnly ? ['--research-role', scopeRole] : [])])) good = false
    }
    if (fullContinuation) readResearchImport(root,ep)
    return good
  }
  const releaseLane = releaseLaneFor(current) && !fullContinuation && !companionRole
  // EP60+ Friday, after both reviewers accepted the exact draft: the producer
  // promotes (idempotently resuming its own receipt), then Claude and Codex
  // each sign a read-only attestation of the promoted subject and source.
  // Neither step renders or spends a card round; a launcher that cannot start
  // leaves the frozen release waiting for attestation on the next tick.
  const methodRead = Number(ep.slice(2)) >= 58 && hasBoundSourceFreeze({ podcastDir: root, episode: ep })
    ? `先讀 ${root}/${ep}/cowork/method-snapshots/manifest.json，並按 role 的 snapshot_path 讀 cowork_workflow、episode_playbook、production_guideline、audience_and_tone、voice_profile、card_format_system；card-process receipt 的 audited 須填實際讀過的這三份受眾／口吻／卡面 snapshot_path 與本集 audience-brief.json，不得拿 root 路徑冒充；不要改讀 root 當下的新版本。`
    : `先讀 ${root}/cowork-workflow.md、EPISODE-PLAYBOOK.md 的本集集型圖卡規範、production-guideline.md。`
  const sealCompanionCandidate = async () => {
    if (!fridayCardsWindow({airDate:current.registry.air_date,now:clock()}).canProduce) {
      result.status='REVIEW_REQUIRED';result.reason='friday_commit_deadline_reached';persist();return null
    }
    const scope=seriesProfile(companionRole).seriesDirName
    const manifestPath=path.join(root,ep,'deliverables.json'),candidateManifest=read(manifestPath)
    const descriptor=candidateManifest.artifacts?.[companionRole]
    if(!descriptor?.cards||Object.values(descriptor.cards).some(rel=>typeof rel!=='string'||!rel.startsWith(`${scope}/`)||rel.includes('/240/')))throw Error('FRIDAY_CANDIDATE_DESCRIPTOR')
    const thumbnails=Object.fromEntries(Object.entries(descriptor.cards).map(([key,rel])=>[key,`${path.posix.dirname(rel)}/240/${path.posix.basename(rel)}`]))
    if(descriptor.thumbnails&&!isDeepStrictEqual(descriptor.thumbnails,thumbnails))throw Error('FRIDAY_CANDIDATE_THUMBNAIL_DESCRIPTOR')
    if(!descriptor.thumbnails){descriptor.thumbnails=thumbnails;atomic(manifestPath,candidateManifest)}
    const qaPath=path.join(root,ep,'card-qa.config.json'),qa=regular(root,`${ep}/card-qa.config.json`)?read(qaPath):{}
    if(qa.scopes!==undefined&&(!qa.scopes||typeof qa.scopes!=='object'||Array.isArray(qa.scopes)))throw Error('FRIDAY_QA_SCOPE_CONFIG_INVALID')
    qa.scopes??={}
    if(!Object.hasOwn(qa.scopes,companionRole)){qa.scopes[companionRole]={allowed_canvas:[[1080,1080]]};atomic(qaPath,qa)}
    const checkpoint={sources:currentSources(root,ep),outputs:cardHashes(root,ep,[companionRole]),qa_scope_sha256:fridayScopedQaHash(root,ep,companionRole)}
    if(result.companion_render_checkpoint&&!isDeepStrictEqual(result.companion_render_checkpoint,checkpoint))throw Error('FRIDAY_RENDER_RESUME_INPUT_DRIFT')
    if(!result.companion_render_checkpoint){result.companion_render_checkpoint=checkpoint;persist()}
    if (!await exec('friday-final-layout-candidate',process.execPath,[path.join(root,'tools/render-weekly-taiwan-watch.mjs'),
      '--episode',ep,'--stage','review','--series-dir',path.join(root,ep,scope),'--layout','candidate-final'])) {
      result.status='REVIEW_REQUIRED';result.reason='final_candidate_not_sealed';persist();return null
    }
    const candidate=fridayCompanionCandidateSubject(root,ep,companionRole)
    const rendered=read(path.join(root,path.posix.dirname(candidate.manifest_path),'render-qa.json'))
    const {weeklyEventFontContractErrors}=require('./lib/weekly-event-font-contract.mjs')
    const {validateCardFontIntegrity}=require('./lib/card-font-integrity.mjs')
    const fontErrors=weeklyEventFontContractErrors(rendered.font_integrity,rendered.font_contract?.loaded??{})
    if(fontErrors.length)throw Error(`FRIDAY_CANDIDATE_FONT_CONTRACT ${fontErrors.join(';')}`)
    if(!qa.scopes[companionRole].font_integrity){
      qa.scopes[companionRole].font_integrity={...rendered.font_integrity.hashes,systemFontFiles:[]};atomic(qaPath,qa)
    }else{
      const errors=validateCardFontIntegrity(rendered.font_integrity,qa.scopes[companionRole].font_integrity)
      if(errors.length)throw Error(`FRIDAY_CANDIDATE_FONT_BASELINE ${errors.join(';')}`)
    }
    result.candidate_manifest=candidate.manifest_path
    result.candidate_manifest_sha256=candidate.manifest_sha256
    result.candidate_source_digest=candidate.source_digest
    result.candidate_output_sha256=cardHashes(root,ep,[companionRole])
    result.candidate_qa_scope_sha256=fridayScopedQaHash(root,ep,companionRole)
    result.draft_review_paths=['claude','codex'].map(who=>path.relative(root,path.join(jobDir,`${who}-review-${attempt}.md`)))
    if(candidate.research_source_digest!==sourceDigest){result.status='PROTECTED_SOURCE_CHANGED';result.reason='candidate_source_drift';persist();return null}
    persist()
    return companionReviewInstructions(candidate)
  }
  const companionReviewInstructions = candidate => {
    return `${typedFridayDefectInstructions}\n${methodRead}\n唯讀審核固定最終版面候選 ${candidate.manifest_path}；原兩尺寸圖全在同目錄，依manifest逐張1080與240實看。這是封存pending候選，不能改canonical/candidate/HTML/PNG/card-data/feed/calendar/editorial/source-map，不能寫別人的findings/原文，不執行--init/--sign/--record。沿source-map與research原件逐數字核對，其他scope或稿件不屬本輪。先寫自己具名反證，再讀另一方原文核對分歧。真缺陷就REJECT並CARD_DEFECT定位，不為求過關補造來源。\n自己的findings固定 ${path.relative(root,jobDir)}/<claude|codex>-findings-${attempt}.json，schema_version=friday-companion-human-findings/v1，provider=自己的小寫，candidate_manifest_sha256=${candidate.manifest_sha256}；cards依manifest1080順序逐張{path:候選相對PNG路徑,content:真內容發現,numbers:逐數字原件核對發現,view_1080:真實看發現,view_240:真實看發現}。另process:{reviewers:[自己的小寫],audited:[實際讀過的podcast-relative原件與方法快照],items:依check-card-process.mjs原ITEMS與status/pass或n_a規則逐項自己的真note,audience:依該checker currentAudienceSnapshot同版exact值}。不拿另一人名字填自己的reviewers。寫完findings後才簽其原bytes SHA，不能回頭改已簽findings。\nACCEPT或REJECT都必須簽同版全部唯一欄位：REVIEWER: Claude或Codex、CARD_REVIEW_VERDICT: ACCEPT或REJECT、CARD_SUBJECT_SHA256: ${candidate.manifest_sha256}、CARD_SOURCE_SHA256: ${sourceDigest}、CARD_CANDIDATE_SOURCE_SHA256: ${candidate.source_digest}、CARD_RENDER_SCOPE_SHA256: ${digest(result.candidate_output_sha256)}、CARD_HUMAN_FINDINGS_SHA256: 自己原findings的真SHA；nonce由runner另附，不共用。可用 node tools/run-podcast-card-job.mjs --friday-candidate-subject ${ep} ${companionRole} 唯讀核身分。`
  }
  const sealOriginalRejection = async () => {
    const reviews=result.draft_review_paths??[]
    if(!reviews.some(rel=>regular(root,rel)&&singleLine(fs.readFileSync(path.join(root,rel),'utf8'),'CARD_REVIEW_VERDICT')==='REJECT'))return false
    const {sealFridayReviewPair}=await import('./lib/friday-review-pair-journal.mjs')
    sealFridayReviewPair(fridayOriginalPairOptions(root,ep,scopeRole,result,clock()))
    const relative=`${path.relative(root,jobDir)}/review-pairs/attempt-${attempt}.json`
    result.terminal_review_pair={path:relative,sha256:sha(path.join(root,relative))}
    result.repair_eligible=false
    persist();return true
  }
  const finishCompanionCandidate = async () => {
    const block=(reason,error)=>{result.status='REVIEW_REQUIRED';result.reason=reason;result.step=reason;result.owner='Code（圖卡主責）';result.input_errors=error?[error.message]:[];result.model_calls=result.steps.filter(step=>MODEL_STEPS.has(step.label)).length;persist();return result}
    try {
      if(prior?.active_child||prior?.pending_model_launch||result.active_child||result.pending_model_launch||result.model_usage_history_incomplete)return block('candidate_original_review_unsettled')
      const api=await import('./lib/friday-companion-promotion.mjs')
      const human=await import('./lib/friday-companion-human-receipts.mjs')
      const ledgerPath=result.promotion_ledger??path.relative(root,path.join(jobDir,'candidate-launcher-ledger.json'))
      const ledger=result.promotion_ledger?read(path.join(root,ledgerPath)):{episode:ep,source_sha256:result.source_sha256,candidate_output_sha256:result.candidate_output_sha256,
        draft_review_paths:result.draft_review_paths,draft_review_provenance:Object.fromEntries(result.draft_review_paths.map(rel=>[rel,result.draft_review_provenance[rel]]))}
      if(!isDeepStrictEqual(ledger.draft_review_paths,result.draft_review_paths)||!isDeepStrictEqual(ledger.draft_review_provenance,Object.fromEntries(result.draft_review_paths.map(rel=>[rel,result.draft_review_provenance?.[rel]]))))throw Error('FRIDAY_PROMOTION_LEDGER_DRIFT')
      if(sha(path.join(root,result.candidate_manifest))!==result.candidate_manifest_sha256)throw Error('FRIDAY_CANDIDATE_CAPTURE_DRIFT')
      for(const rel of ledger.draft_review_paths){
        const proof=ledger.draft_review_provenance[rel],label=`${proof?.provider}-card-review`
        const calls=generationUsage(result).filter(row=>row.attempt===attempt&&row.label===label)
        if(proof?.group_gone!==true||calls.length!==1||calls[0].code!==0||calls[0].group_gone!==true)throw Error('FRIDAY_ORIGINAL_REVIEW_UNSETTLED')
        if(!regular(root,proof.launcher_path)||sha(path.join(root,proof.launcher_path))!==proof.launcher_sha256)throw Error('FRIDAY_ORIGINAL_LAUNCHER_DRIFT')
      }
      if(!result.promotion_ledger){
        // Reopen native candidate inventory and both original signatures before
        // recording a rejection. Promotion still requires two ACCEPTs below.
        const candidate=fridayCompanionCandidateSubject(root,ep,companionRole)
        if(candidate.manifest_sha256!==result.candidate_manifest_sha256||candidate.research_source_digest!==sourceDigest)throw Error('FRIDAY_REJECT_CANDIDATE_DRIFT')
        if(await sealOriginalRejection())return block('friday_original_pair_rejected')
      }
      if(!result.promotion_ledger){
        api.verifyFridayCompanionCandidateReviews({podcastDir:root,episode:ep,role:companionRole,candidateManifest:result.candidate_manifest,trustedLedger:ledger})
        const value=JSON.stringify(ledger,null,2)+'\n'
        if(regular(root,ledgerPath)){if(fs.readFileSync(path.join(root,ledgerPath),'utf8')!==value)throw Error('FRIDAY_PROMOTION_LEDGER_DRIFT')}
        const {writeFridayArchiveOnce}=await import('./lib/friday-signed-draft.mjs')
        writeFridayArchiveOnce(root,ledgerPath,Buffer.from(value))
        result.promotion_ledger=ledgerPath;result.promotion_ledger_sha256=sha(path.join(root,ledgerPath));persist()
      }
      if(sha(path.join(root,ledgerPath))!==result.promotion_ledger_sha256)throw Error('FRIDAY_PROMOTION_LEDGER_DRIFT')
      if(ledger.candidate_output_sha256?.['card-qa.config.json']!==fridayScopedQaHash(root,ep,companionRole))throw Error('FRIDAY_QA_CHANGED_AFTER_REVIEW')
      for(const file of ledger.draft_review_paths){
        const raw=fs.readFileSync(path.join(root,file),'utf8')
        if(singleLine(raw,'CARD_RENDER_SCOPE_SHA256')!==digest(ledger.candidate_output_sha256))throw Error('FRIDAY_REVIEW_RENDER_SCOPE_MISSING')
      }
      if(!fridayCardsWindow({airDate:current.registry.air_date,now:clock()}).canProduce)return block('friday_commit_deadline_reached')
      if(producerIsBusy())return block('producer_busy_before_promotion')
      const proof=api.promoteFridayCompanionCandidate({podcastDir:root,episode:ep,role:companionRole,candidateManifest:result.candidate_manifest,trustedLedger:ledger})
      human.materializeFridayCompanionHumanReceipts({podcastDir:root,episode:ep,role:companionRole})
      // First baseline binds the exact deterministic output. Subsequent retries
      // verify the existing receipt; they cannot erase a failed source history.
      const sourceReceipt=`${path.relative(root,jobDir)}/card-render-receipt.json`
      if(!regular(root,sourceReceipt)&&!await exec('friday-companion-source-record',process.execPath,[path.join(root,'tools/check-card-source-alignment.mjs'),ep,'--record','--research-role',companionRole]))return block('source_receipt_not_recorded')
      let good=await verifyGates()
      result.sets=inspectSets(root,current)
      if(!result.sets.every(set=>set.status==='PRESENT_UNVERIFIED')||digest(currentSources(root,ep))!==sourceDigest)good=false
      human.verifyFridayCompanionHumanReceipts({podcastDir:root,episode:ep,role:companionRole})
      if(!fridayCardsWindow({airDate:current.registry.air_date,now:clock()}).canProduce)return block('friday_verification_finished_after_deadline')
      result.status=good?'CARDS_VERIFIED':'COMPANION_PROMOTION_REQUIRED'
      result.reason=good?'candidate_pair_and_four_gates_verified':'candidate_promotion_gates_pending'
      result.review_paths=result.draft_review_paths
      result.output_sha256=cardHashes(root,ep,[companionRole])
      result.finished_at=clock().toISOString()
      if(good){result.last_verified_source_digest=sourceDigest;result.verified_evidence_sha256=releaseEvidenceHashes(root,ep,result.review_paths,companionRole)}
      result.model_calls=result.steps.filter(step=>MODEL_STEPS.has(step.label)).length
      persist();return result
    }catch(error){return block('candidate_promotion_blocked',error)}
  }
  const runCompanionFirstReviews = async instructions => {
    const block=(reason,error)=>{result.status='REVIEW_REQUIRED';result.reason=reason;if(error)result.input_errors=[error.message];persist();return result}
    try {
      const history=generationUsage(result)
      if(prior?.active_child||prior?.pending_model_launch||result.active_child||result.pending_model_launch||result.model_usage_history_incomplete
        ||history.some(row=>row.attempt!==attempt||row.code!==0||row.group_gone!==true||!['claude-card-production','claude-card-review','codex-card-review'].includes(row.label))
        ||!reviewSettled('claude-card-production'))return block('candidate_original_review_unsettled')
      for(const provider of ['claude','codex']) {
        const relative=path.relative(root,path.join(jobDir,`${provider}-review-${attempt}.md`)),label=`${provider}-card-review`
        const candidate=fridayCompanionCandidateSubject(root,ep,companionRole)
        if(candidate.manifest_sha256!==result.candidate_manifest_sha256||candidate.source_digest!==result.candidate_source_digest
          ||candidate.research_source_digest!==sourceDigest||fridayScopedQaHash(root,ep,companionRole)!==result.candidate_qa_scope_sha256||!isDeepStrictEqual(cardHashes(root,ep,[companionRole]),result.candidate_output_sha256))return block('candidate_originals_changed_before_review')
        const proof=result.draft_review_provenance?.[relative]
        if(proof&&reviewSettled(label)) {
          if(proof.group_gone!==true||proof.launcher_code!==0||proof.review_sha256!==sha(path.join(root,relative))
            ||proof.findings_sha256!==sha(path.join(root,proof.findings_path))||proof.launcher_sha256!==sha(path.join(root,proof.launcher_path))
            ||singleLine(fs.readFileSync(path.join(root,relative),'utf8'),'CARD_REVIEW_RUN_NONCE')!==proof.nonce)return block('candidate_original_review_unsettled')
          continue
        }
        if(proof||history.some(row=>row.label===label)||['review','findings','review-launcher'].some(kind=>present(root,path.relative(root,path.join(jobDir,`${provider}-${kind}-${attempt}.${kind==='review'?'md':kind==='findings'?'json':'log'}`)))))return block('candidate_original_review_unsettled')
        if(!fridayCardsWindow({airDate:current.registry.air_date,now:clock()}).canProduce)return block('friday_model_deadline_reached')
        if(producerIsBusy())return block('producer_busy_before_review')
        if(!diskSpaceCheck()?.ok)return block('candidate_review_disk_pending')
        const brief=path.join(jobDir,`${provider}-candidate-review-${attempt}.md`)
        fs.writeFileSync(brief,`${instructions}\n你是${provider==='claude'?'Claude':'Codex'}獨立內容審核者；只寫自己的原文${relative}與${provider}-findings-${attempt}.json。這是本候選唯一一次內容審核；先獨立反證再讀另一方原文，不照抄其結論。`)
        const settled=await exec(label,'/bin/bash',[path.join(workspaceRoot,`scripts/launch-${provider}.sh`),'--local',brief],workspaceRoot,provider==='claude'?{...process.env,...CLAUDE_MODEL_ENV,CLAUDE_LOCAL_OUTPUT_FORMAT:'json'}:process.env)
        if(!settled||!reviewSettled(label)||result.draft_review_provenance?.[relative]?.group_gone!==true)return block('candidate_original_review_unsettled')
      }
      result.review_paths=result.draft_review_paths
      return await finishCompanionCandidate()
    }catch(error){return block('candidate_first_review_blocked',error)}
  }
  if(candidateReviewOnce&&prior?.candidate_manifest&&prior?.draft_review_paths?.length===2){
    attempt=prior.attempts
    if(['claude-card-review','codex-card-review'].every(reviewSettled))return await finishCompanionCandidate()
    return await runCompanionFirstReviews(companionReviewInstructions(fridayCompanionCandidateSubject(root,ep,companionRole)))
  }
  if(candidateReviewOnce&&(prior?.companion_render_checkpoint||prior?.generation_production_complete)&&!prior.candidate_manifest){
    attempt=prior.attempts
    try {
      if(prior.active_child||prior.pending_model_launch||prior.model_usage_history_incomplete)throw Error('FRIDAY_RENDER_RESUME_UNSETTLED')
      const produced=generationUsage(prior).filter(row=>row.attempt===attempt&&row.label==='claude-card-production')
      if(produced.length!==1||produced[0].code!==0||produced[0].group_gone!==true||generationUsage(prior).length!==1)throw Error('FRIDAY_RENDER_RESUME_UNSETTLED')
      if(producerIsBusy()||!diskSpaceCheck()?.ok)throw Error('FRIDAY_RENDER_RESUME_RESOURCE_PENDING')
      if(prior.generation_production_complete&&(!isDeepStrictEqual(prior.source_sha256,currentSources(root,ep))||!isDeepStrictEqual(prior.generation_production_output_sha256,cardHashes(root,ep,[companionRole]))))throw Error('FRIDAY_REPAIR_PRODUCTION_DRIFT')
      const instructions=await sealCompanionCandidate();if(!instructions)return result
      return await runCompanionFirstReviews(instructions)
    }catch(error){result.status='REVIEW_REQUIRED';result.reason='final_candidate_resume_blocked';result.input_errors=[error.message];persist();return result}
  }
  const runSingleCarousel = async () => {
    const block=(reason,error)=>{
      result.status='REVIEW_REQUIRED';result.reason=reason
      if(error)result.input_errors=[error.message]
      result.model_calls=result.steps.filter(step=>MODEL_STEPS.has(step.label)).length
      persist();return result
    }
    const fence=()=>{
      if(!fridayCardsWindow({airDate:current.registry.air_date,now:clock()}).canProduce)throw Error('FRIDAY_MODEL_DEADLINE_REACHED')
      if(producerIsBusy())throw Error('FRIDAY_PRODUCER_BUSY')
    }
    const archiveApi=await import('./lib/friday-signed-draft.mjs')
    const write=(relative,value)=>archiveApi.writeFridayArchiveOnce(root,relative,Buffer.from(JSON.stringify(value,null,2)+'\n'))
    const relativeDir=path.relative(root,jobDir)
    attempt=prior?.attempts||1
    try {
      if(prior?.active_child||prior?.pending_model_launch||prior?.model_usage_history_incomplete)return block('carousel_usage_or_child_unsettled')
      if(verifyReviewedOnly)return block('carousel_readonly_complete_required')
      // Once a pair was accepted, resume only deterministic writers. Never buy
      // another review to make a procedural failure look like a fresh round.
      if(!result.draft_acceptance) {
        if(!result.carousel_production_complete) {
          if(result.carousel_production_started || generationUsage(prior).some(x=>x.label==='claude-card-production'))return block('carousel_production_failed_no_rebuy')
          const mainline=inspectMainline({podcastDir:root,now:clock()})
          if(!['ISSUED_VERIFIED','TERMINAL_VERIFIED'].includes(mainline.status)||mainline.episode!==ep)return block('carousel_mainline_unverified')
          if(!diskSpaceCheck()?.ok)return block('carousel_disk_pending')
          fence()
          const before=snapshot(root,ep,true),beforeSources=currentSources(root,ep)
          const qaConfig=path.join(root,ep,'card-qa.config.json')
          const withoutFont=value=>{
            const copy=structuredClone(value)
            if(copy.scopes?.friday_carousel){delete copy.scopes.friday_carousel.font_integrity;if(!Object.keys(copy.scopes.friday_carousel).length)delete copy.scopes.friday_carousel}
            if(copy.scopes&&!Object.keys(copy.scopes).length)delete copy.scopes
            return copy
          }
          const priorQa=fs.existsSync(qaConfig)?read(qaConfig):{}
          const producer=path.join(jobDir,`producer-${attempt}.md`)
          fs.writeFileSync(producer,`本集 ${ep} (${current.registry.air_date})，只產製 friday_carousel 四張草稿。先讀 cowork/brief.research.json、其 method-snapshots/manifest.json 指定卡面/口吻/受眾/工作流程及已seal研究原件。Q1只依正式 indexed issuance 或已驗 terminal，Q2–Q4依 final scan/finalization；日期按本集官方交易日曆與正式policy。不得寫 canonical、registry、tools、研究、author state、稿件、Notion。\n產出當集 card-data.json(draft=true)、draft-roster-projection.json(schema=${DRAFT_PROJECTION_SCHEMA}，roster_source、window、benchmark、evaluation_order=${JSON.stringify(IMPLEMENTED_STEPS)}、profile_snapshots、hybrid_selection_authority 均依真原件)、render-options.json（schema_version=friday-carousel-render-options-v1、episode=${ep.toUpperCase()}、revealWindows、closedDayNames、revealCorrection 五key）。用 node tools/render-friday-carousel-draft.mjs --episode ${ep} 走受控 renderer，產四頁1080與240及render-qa；native font_integrity只能由renderer依真Chrome/字型binary metadata機械產生，禁止手填hash或引用testlib。deliverables只宣告本scope成品。card-qa.config.json只允renderer機械補native font_integrity；其餘既有欄位原樣保留，不自行新增allowed_canvas或其他斷言，也不重寫其他scope。\n這次只有產製，不是接受審核；禁止先填雙reviewers、human findings、任何人工receipt或ACCEPT，不代簽nonce。缺真來源即停，勿造數字或繞validator。\n`)
          if(repairContract)fs.appendFileSync(producer,`\n${repairContract.instructions}\n`)
          result.attempts=attempt;result.status='RUNNING';result.carousel_production_started=true;persist()
          const produced=await exec('claude-card-production','/bin/bash',[path.join(workspaceRoot,'scripts/launch-claude.sh'),'--local',producer],workspaceRoot,{...process.env,...CLAUDE_MODEL_ENV,CLAUDE_LOCAL_OUTPUT_FORMAT:'json'})
          if(!produced)return block('carousel_production_failed_no_reviews')
          if(repairContract)repairContract.verify()
          const after=snapshot(root,ep,true)
          const protectedChanged=Object.keys(before).filter(name=>after[name]!==before[name])
          const owned=new Set([...Object.keys(draftProjectionBinding(root,ep)),`${fridayCardDir(root,ep)}/render-options.json`,`${fridayCardDir(root,ep)}/render-qa.json`,`${ep}/card-qa.config.json`])
          const fresh=currentSources(root,ep)
          if(!isDeepStrictEqual(withoutFont(priorQa),withoutFont(fs.existsSync(qaConfig)?read(qaConfig):{})))return block('carousel_protected_qa_changed')
          const drift=[...new Set([...Object.keys(beforeSources),...Object.keys(fresh)])].filter(name=>beforeSources[name]!==fresh[name]&&!owned.has(name))
          if(protectedChanged.length||drift.length){result.changed=[...protectedChanged,...drift];return block('carousel_protected_source_changed')}
          result.carousel_production_complete=true;sourceHashes=fresh;sourceDigest=digest(fresh);result.source_sha256=fresh;persist()
        }
        if(!result.draft_archive) {
          fence()
          if(releaseStage(root,ep)||!draftIsCurrent(root,ep))return block('carousel_capture_requires_unreleased_draft')
          const { prereviewFridayCarouselQa } = await import('./lib/friday-prereview-qa.mjs')
          const preflightSources=currentSources(root,ep)
          const preflightOutputs=cardHashes(root,ep,[RESEARCH_CARD_ROLE])
          await prereviewFridayCarouselQa({root,episodeArg:ep,now:clock()})
          fence()
          if(!isDeepStrictEqual(currentSources(root,ep),preflightSources)||!isDeepStrictEqual(cardHashes(root,ep,[RESEARCH_CARD_ROLE]),preflightOutputs))return block('carousel_prereview_inputs_changed')
          const baseline=`${relativeDir}/equivalence-source-baseline.json`,receipt=generationContext?.generation===2?`${relativeDir}/card-render-receipt.json`:`${ep}/card-render-receipt.json`
          // Capture may have durably written its mirror before the parent got
          // its return value. Only that exact mirror may extend the saved map.
          const captureSourcesCurrent=(expected,mirror)=>{
            const allowed={...expected}
            if(present(root,baseline)){
              if(!regular(root,baseline)||sha(path.join(root,baseline))!==mirror)return false
              allowed[baseline]=mirror
            }
            return isDeepStrictEqual(currentSources(root,ep),allowed)
          }
          if(!result.carousel_capture_checkpoint){
            const expected=prior?.carousel_production_complete?prior.source_sha256:result.source_sha256
            const mirror=regular(root,receipt)?sha(path.join(root,receipt)):null
            if(!expected||!captureSourcesCurrent(expected,mirror))return block('carousel_sources_changed_before_capture')
            if(!present(root,baseline)&&!await exec('friday-draft-source-baseline',process.execPath,[path.join(root,'tools/check-card-source-alignment.mjs'),ep,'--record','--research-role',RESEARCH_CARD_ROLE]))return block('carousel_draft_baseline_failed')
            result.carousel_capture_checkpoint={sources:expected,baseline_sha256:sha(path.join(root,receipt))}
            if(prior?.carousel_production_complete)result.carousel_capture_recovery_only=true
            persist()
          }
          const checkpoint=result.carousel_capture_checkpoint
          if(!captureSourcesCurrent(checkpoint.sources,checkpoint.baseline_sha256)||sha(path.join(root,receipt))!==checkpoint.baseline_sha256)return block('carousel_capture_checkpoint_drift')
          if(prior?.carousel_capture_checkpoint)result.carousel_capture_recovery_only=true
          fence()
          const captured=archiveApi.captureFridayDraftArchive({root,episodeArg:ep,now:clock()})
          result.draft_archive=captured;result.draft_evidence_sha256=captured.payload_ref.sha256
          sourceHashes=currentSources(root,ep);sourceDigest=digest(sourceHashes)
          if(sourceDigest!==captured.payload.source_digest)throw Error('CAROUSEL_CAPTURE_SOURCE_MISMATCH')
          result.source_sha256=sourceHashes;result.output_sha256=captured.payload.output_sha256
          result.draft_review_paths=['claude','codex'].map(who=>`${relativeDir}/${who}-review-${attempt}.md`)
          persist()
        }
        if(!reviewSettled('claude-card-production')||generationUsage(result).some(row=>row.attempt!==attempt||row.code!==0||row.group_gone!==true||!['claude-card-production','claude-card-review','codex-card-review'].includes(row.label)))return block('carousel_usage_or_child_unsettled')
        const archive=result.draft_archive
        const payloadRaw=carouselEquivalenceApi.readFridayArchiveFile(path.join(root,archive.archive_root),archive.payload_ref)
        const payload=JSON.parse(payloadRaw)
        if(!isDeepStrictEqual(payload,archive.payload))throw Error('CAROUSEL_ARCHIVE_STATE_DRIFT')
        // Reopen the original archive before each paid launch, then compare
        // every current source/output. A first reviewer cannot change pixels.
        const readSnapshot=()=>({payload:fs.readFileSync(path.join(root,archive.archive_root,archive.payload_ref.path)),
          files:Object.fromEntries(Object.entries(payload.files).map(([name,ref])=>[name,carouselEquivalenceApi.readFridayArchiveFile(path.join(root,archive.archive_root),ref)]))})
        const originalsCurrent=()=>digest(currentSources(root,ep))===payload.source_digest
          &&isDeepStrictEqual(cardHashes(root,ep,[RESEARCH_CARD_ROLE]),payload.output_sha256)
        for(const provider of ['claude','codex']) {
          const relative=`${relativeDir}/${provider}-review-${attempt}.md`
          const label=`${provider}-card-review`
          const proof=result.draft_review_provenance?.[relative]
          if(proof?.launcher_code===0&&reviewSettled(label)){
            if(proof.review_sha256!==sha(path.join(root,relative))||proof.findings_sha256!==sha(path.join(root,proof.findings_path))
              ||proof.launcher_sha256!==sha(path.join(root,`${relativeDir}/${provider}-review-launcher-${attempt}.log`))
              ||proof.candidate_evidence_sha256!==result.draft_evidence_sha256
              ||singleLine(fs.readFileSync(path.join(root,relative),'utf8'),'CARD_REVIEW_RUN_NONCE')!==proof.nonce)return block('carousel_original_review_unsettled')
            continue
          }
          if(generationUsage(result).some(row=>row.label===label&&row.attempt===attempt))return block('carousel_original_review_unsettled')
          if(proof||[relative,`${relativeDir}/${provider}-findings-${attempt}.json`,`${relativeDir}/${provider}-review-launcher-${attempt}.log`].some(name=>present(root,name)))return block('carousel_original_review_unsettled')
          if(!diskSpaceCheck()?.ok)return block('carousel_disk_pending')
          fence();readSnapshot()
          if(!originalsCurrent())return block('carousel_originals_changed_before_review')
          const reviewBrief=path.join(jobDir,`${provider}-single-draft-${attempt}.md`)
          fs.writeFileSync(reviewBrief,`${typedFridayDefectInstructions}\n你是${provider==='claude'?'Claude':'Codex'}，本次唯一一次 friday_carousel 唯讀內容審核。先獨立看卡、逐數字/公司/日期追來源、逐張實開1080和240，寫自己的反證，之後才讀另一位結論。不得改圖/HTML/card-data/來源/canonical/receipt或代另一人簽名。\n同版封包 ${archive.archive_root}/payload.json，SHA ${archive.payload_ref.sha256}；payload.files指向archive raw，images列原1080/240，paths.human_process與visual_subject是待你實審subject，並非人工已通過。請同時核對當下原件。依原method snapshots/card-format與audience要求核audited/items/audience。\n先寫 ${relativeDir}/${provider}-findings-${attempt}.json，closed schema {schema_version:'friday-human-findings/v1',provider:'${provider}',draft_evidence_sha256:'${archive.payload_ref.sha256}',cards:[依序${JSON.stringify(payload.images.filter(x=>x.view===1080).map(x=>x.path))}各{path,content,numbers,view_1080,view_240}皆真文字],process:{reviewers:['${provider}'],audited:實讀原snapshot與audience路徑,items:原checker各key之{status,note},audience:原checker要求exact內容}}。只列自己，不預填另一人。\n再寫 ${relative} 原文，八項各唯一一行：REVIEWER: ${provider==='claude'?'Claude':'Codex'}；CARD_REVIEW_VERDICT: ACCEPT或REJECT；CARD_SUBJECT_SHA256: ${payload.subject}；CARD_SOURCE_SHA256: ${payload.source_digest}；CARD_DRAFT_PROJECTION_SHA256: ${payload.draft_projection_digest}；CARD_DRAFT_EVIDENCE_SHA256: ${archive.payload_ref.sha256}；CARD_HUMAN_FINDINGS_SHA256: 自己findings原檔SHA；CARD_REVIEW_RUN_NONCE由runner附下。REJECT也保留自己findings、原subject/source/nonce，另寫CARD_DEFECT: 檔案:定位與真缺陷。不得因來源/容量/程序暫失敗造內容缺陷。\n`)
          const settled=await exec(label,'/bin/bash',[path.join(workspaceRoot,`scripts/launch-${provider}.sh`),'--local',reviewBrief],workspaceRoot,provider==='claude'?{...process.env,...CLAUDE_MODEL_ENV,CLAUDE_LOCAL_OUTPUT_FORMAT:'json'}:process.env)
          if(!settled||!reviewSettled(label)||result.draft_review_provenance?.[relative]?.launcher_code!==0)return block('carousel_original_review_unsettled')
          if(!originalsCurrent())return block('carousel_readonly_review_changed_originals')
        }
        if(!originalsCurrent())return block('carousel_originals_changed_before_pair_acceptance')
        result.review_paths=[...result.draft_review_paths]
        result.rejected_review_sha256=Object.fromEntries(result.review_paths.filter(name=>regular(root,name)).map(name=>[name,sha(path.join(root,name))]))
        if(await sealOriginalRejection())return block('friday_original_pair_rejected')
        const provenance=Object.fromEntries(result.review_paths.map(name=>[name,result.draft_review_provenance?.[name]]))
        const refs=result.review_paths.map(name=>{
          const proof=provenance[name]
          if(!proof?.provider)throw Error('CAROUSEL_ORIGINAL_REVIEW_MISSING')
          const reference=name=>{const raw=fs.readFileSync(path.join(root,name));return {path:name,sha256:crypto.createHash('sha256').update(raw).digest('hex'),bytes:raw.length}}
          return {...reference(name),findings_ref:reference(proof.findings_path),launcher_ref:reference(`${relativeDir}/${proof.provider}-review-launcher-${attempt}.log`)}
        })
        const acceptance={schema_version:'friday-draft-acceptance-v2',episode:ep,attempt,authority:archive.authority,evidence_mode:'deterministic-equivalence-v1',
          draft_evidence:archive.payload_ref.sha256,...Object.fromEntries(['subject','output_sha256','source_digest','source_sha256','draft_projection','draft_projection_digest'].map(key=>[key,payload[key]])),
          reviews:result.review_paths,review_provenance:provenance,human_findings:Object.fromEntries(refs.map(row=>[provenance[row.path].provider,row.findings_ref]))}
        carouselEquivalenceApi.verifyFridaySignedDraft({root,snapshot:readSnapshot(),acceptance,authority:archive.authority,inventory:archive.inventory,
          ledgerProvenance:provenance,reviews:refs.map(row=>({path:row.path,bytes:fs.readFileSync(path.join(root,row.path)),findingsPath:row.findings_ref.path,
            findingsBytes:fs.readFileSync(path.join(root,row.findings_ref.path)),launcherBytes:fs.readFileSync(path.join(root,row.launcher_ref.path))}))})
        fence()
        const accepted=write(`${relativeDir}/draft-acceptance-${attempt}.json`,acceptance)
        const input=write(`${relativeDir}/equivalence-input.json`,{schema_version:'friday-equivalence-input/v1',episode:ep,authority:archive.authority,
          archive_root:archive.archive_root,payload_ref:archive.payload_ref,inventory:archive.inventory,acceptance_ref:accepted,reviews:refs})
        result.draft_acceptance=accepted.path;result.equivalence_input=input.path;persist()
      }
      if(!['claude-card-review','codex-card-review'].every(reviewSettled))return block('carousel_original_review_unsettled')
      const mechanical=path.join(root,'tools/lib/friday-mechanical-release.mjs')
      const scope=path.posix.basename(fridayCardDir(root,ep))
      const writers=[['friday-release-prepare',path.join(root,'tools/prepare-friday-release.mjs'),[ep,'--promote','--accepted',result.draft_acceptance]],
        ['friday-release-audit',mechanical,[ep,'--root',root,'--audit']],
        ['friday-release-materialize',mechanical,[ep,'--root',root,'--materialize']],
        ['friday-release-source-transition',path.join(root,'tools/check-card-source-alignment.mjs'),[ep,'--record','--scope-extend','--refresh-scope',scope,'--reason','friday-single-draft-v2 deterministic promotion','--mechanical-carousel','--research-role',RESEARCH_CARD_ROLE]],
        ['friday-release-complete',mechanical,[ep,'--root',root,'--complete']]]
      for(const [label,file,args]of writers){fence();if(!await exec(label,process.execPath,[file,...args]))return block(`${label}_blocked`);fence()}
      carouselEquivalenceApi.verifyFridayReleaseEquivalence({root,episodeArg:ep,phase:'complete'})
      result.source_sha256=currentSources(root,ep);result.output_sha256=cardHashes(root,ep,[RESEARCH_CARD_ROLE])
      fence()
      result.status='CARDS_VERIFIED';result.finished_at=clock().toISOString();result.last_verified_source_digest=digest(result.source_sha256)
      result.model_calls=result.steps.filter(step=>MODEL_STEPS.has(step.label)).length;persist();return result
    } catch(error) {if(error.message==='CARD_CHILD_PROCESS_ALIVE')return result;return block(error.message==='FRIDAY_MODEL_DEADLINE_REACHED'?'friday_commit_deadline_reached':'carousel_single_draft_blocked',error)}
  }
  const finishRelease = async round => {
    const acceptance = result.draft_acceptance
    const released = await exec('friday-release-prepare', process.execPath,
      [path.join(root, 'tools/prepare-friday-release.mjs'), ep, '--promote', '--accepted', acceptance])
    if (!released) {
      result.status = 'RELEASE_BLOCKED'
      result.next_action = `週五發行 producer 未通過（見 ${path.relative(root, path.join(jobDir, `attempt-${attempt}.log`))} 與 ${path.relative(root,jobDir)}/${RELEASE_RECEIPT}）。${releaseStage(root, ep) ? 'canonical 已開始升格：下一個 tick 只續跑 producer，不重畫、不自動撤回；差異須人工裁定。' : 'canonical 未寫入：修正草稿投影或來源後，下一輪重畫並重簽草稿。'}Code 可跑 node tools/prepare-friday-release.mjs ${ep} --check 確認。`
      persist(); return result
    }
    result.pre_release_source_sha256 ??= result.source_sha256
    const releasedSources = currentSources(root, ep)
    const releasedDigest = digest(releasedSources)
    result.source_sha256 = releasedSources
    const baseline = snapshot(root, ep, scopeOnly)
    const subject = cardSubject(root, ep, inventory.map(s => s.role))
    // Promotion changes the Friday HTML (marker), card-data and adds
    // published-calls; the draft receipts bound the draft bytes. The card
    // process receipt is re-bound to the promoted HTML and waits for both
    // attestations; the source receipt moves only through the named
    // --scope-extend --refresh-scope transition bound to the same two files.
    const scope = path.posix.relative(ep, fridayCardDir(root, ep))
    const repairSuffix = result.reviewed_repair_id ? `-repair-${result.reviewed_repair_id}` : ''
    const evidence = { 'claude-release-attestation': `reviews/claude-release-attest-${round}${repairSuffix}.md`,
      'codex-release-attestation': `reviews/codex-release-attest-${round}${repairSuffix}.md` }
    const files = Object.fromEntries(Object.entries(evidence).map(([label, rel]) => [label, path.join(root, ep, rel)]))
    result.review_paths = Object.values(files).map(p => path.relative(root, p))
    persist()
    fs.mkdirSync(path.join(root, ep, 'reviews'), { recursive: true })
    const receiptsBlocked = next => {
      result.status = 'REVIEW_REQUIRED'
      result.next_action = `發行已凍結，但升格後的卡面收據 transition 未通過（${next}；見 ${path.relative(root, path.join(jobDir, `attempt-${attempt}.log`))}）。canonical 不覆寫、不自動撤回；修正後下一個 tick 只重跑確定性步驟。`
      persist(); return result
    }
    if (!await exec('friday-release-process-rebind', process.execPath, [path.join(root, 'tools/check-card-process.mjs'), ep,
      '--scope', scope, '--release-rebind', '--evidence', evidence['claude-release-attestation'], '--evidence', evidence['codex-release-attestation']])) {
      return receiptsBlocked('製程收據無法改綁升格後 HTML')
    }
    let processDigest
    try { processDigest = releaseProcessDigest(root, ep, scope) }
    catch (error) { return receiptsBlocked(`製程收據改綁後讀不到 release_transition：${error.message}`) }
    const alignArgs = [path.join(root, 'tools/check-card-source-alignment.mjs'), ep, '--record', '--scope-extend',
      '--refresh-scope', scope, '--reason', `${ep} 週五發行升格：HTML release marker、card-data 升格欄位與未發布 published-calls 快照；兩方當版復核`]
    let scopeSubject = null
    const proof = result.release_attestation_provenance ??= {}
    const attested = label => {
      const item = proof[label]
      return item?.round === round && item.launcher_code === 0 && /^[a-f0-9]{32}$/u.test(item.nonce ?? '')
        && regular(root, path.relative(root, files[label])) && sha(files[label]) === item.review_sha256
        && releaseAttested(files[label], label, { subject, sourceDigest: releasedDigest, processDigest, scopeSubject, nonce: item.nonce })
    }
    if (ATTESTATION_STEPS.some(label => proof[label] && !attested(label))) {
      return receiptsBlocked('已由 launcher 簽過的當版覆核原文或來源換版；不自動覆寫簽名，須人工查明')
    }
    const transitioned = releaseSourceTransitioned(root, ep, Object.values(evidence))
    if (transitioned && !ATTESTATION_STEPS.every(attested)) {
      return receiptsBlocked('來源 transition 已存在，但缺該兩次 launcher 的當版成功回執；預放簽名檔不得冒充模型覆核')
    }
    if (!transitioned && !ATTESTATION_STEPS.every(attested)) {
      const log = activeLog()
      const offset = fs.existsSync(log) ? fs.statSync(log).size : 0
      await exec('friday-release-scope-subject', process.execPath, [...alignArgs, '--subject-preview'])
      const text = fs.existsSync(log) ? fs.readFileSync(fridayArtifactFileForPath(log)).subarray(offset).toString('utf8') : ''
      const found = [...text.matchAll(/^SCOPE_EXTENSION_SUBJECT_SHA256=([a-f0-9]{64})$/gmu)]
      if (result.steps.at(-1)?.code !== 3 || found.length !== 1 || !/^PREVIEW_ONLY/mu.test(text)) {
        return receiptsBlocked('來源綁定的 scope transition 預覽不成立')
      }
      scopeSubject = found[0][1]
    }
    const tried = []
    const issuedNonces = {}
    const exhausted = []
    const launchCounts = result.release_attestation_launches ??= { ...prior?.release_attestation_launches }
    for (const label of ATTESTATION_STEPS) {
      if (attested(label)) continue
      if ((launchCounts[label] ?? 0) >= MAX_ATTESTATION_AUTO_LAUNCHES) {
        exhausted.push(label)
        continue
      }
      const brief = path.join(jobDir, `${label}-${round}${repairSuffix}.md`)
      const reviewer = label.startsWith('claude') ? 'Claude' : 'Codex'
      const nonce = crypto.randomBytes(16).toString('hex')
      issuedNonces[label] = nonce
      const beforeSha = regular(root, path.relative(root, files[label])) ? sha(files[label]) : null
      fs.writeFileSync(brief, `本集 ${ep} (${current.registry.air_date}) 週五發行，cwd=${root}。\n你是 ${reviewer} 的唯讀發行 attestation（當版復核）。兩位審核者已接受 ${acceptance} 所記的草稿；確定性 producer 依 ${path.relative(root,jobDir)}/${RELEASE_RECEIPT} 升格並寫出 ${ep}/frozen-calls.json、forecast-contracts.json、published-calls.json。逐項核對：PNG 與草稿簽的 bytes 相同、HTML 只差 release marker、card-data 只差 draft／canonical_frozen_calls_sha256／generated_from 兩個 canonical sha／dates.issued_at、若 EP64 card-data.reviewed_presentation.evaluation_disposition 明定 disclosure_only：須核對 reviewed-evaluation-disposition.json 與 PREPARING/雙簽原件同版，三份 canonical calls/contracts 必須都是空集合、frozen/published disclosure 皆為原五檔同序且 scored=false，Q1 CASH 不變，EP62晚發排除投影不改舊原件；其他情況三份 canonical 的名單與順序等於草稿投影，並用眼睛看最終 PNG。\n升格使草稿時的卡面收據失效，runner 已預寫：${ep}/card-process-receipt.json 的 scope ${scope} 改綁升格後 HTML 並帶 release_transition（items／reviewers 沿用草稿審核）；核對 from／to 與 release 收據一致、那些 items 對當版卡面仍成立，visual-signoff 的四張 PNG sha 未變。來源綁定將以 node tools/check-card-source-alignment.mjs ${alignArgs.slice(1).map(a => (/\s/u.test(a) ? JSON.stringify(a) : a)).join(' ')} --subject-preview 算出的 subject 記錄（可自行重跑核對）。\n不得修改任何檔案（只寫你自己的原文）；有任何不符寫 REJECT 並列出差異，不要修。只有全部相符，原文 ${files[label]} 才各附唯一一行：CARD_REVIEW_VERDICT: ACCEPT、CARD_SUBJECT_SHA256: ${subject}（node tools/run-podcast-card-job.mjs --subject ${ep}）、CARD_SOURCE_SHA256: ${releasedDigest}、CARD_PROCESS_RELEASE_SHA256: ${processDigest}、SCOPE_EXTENSION_REVIEW: v1、REVIEWER: ${reviewer}、REVIEW_SUBJECT_SHA256: ${scopeSubject}、CARD_REVIEW_RUN_NONCE: ${nonce}、DECISION: PASS。`)
      tried.push(label)
      if (researchOnly) {launchCounts[label] = (launchCounts[label] ?? 0) + 1; persist()}
      const launched = await exec(label, '/bin/bash', [path.join(workspaceRoot, `scripts/${label.startsWith('claude') ? 'launch-claude.sh' : 'launch-codex.sh'}`), '--local', brief],
        workspaceRoot, label.startsWith('claude') ? { ...process.env, ...CLAUDE_MODEL_ENV, CLAUDE_LOCAL_OUTPUT_FORMAT: 'json' } : process.env)
      if (!researchOnly) launchCounts[label] = (launchCounts[label] ?? 0) + 1
      persist()
      if (launched && regular(root, path.relative(root, files[label])) && sha(files[label]) !== beforeSha
        && releaseAttested(files[label], label, { subject, sourceDigest: releasedDigest, processDigest, scopeSubject, nonce })) {
        proof[label] = { round, launcher_code: 0, nonce, review_sha256: sha(files[label]) }
        persist()
      }
    }
    const changed = Object.entries(baseline).filter(([relative, hash]) => snapshot(root, ep, scopeOnly)[relative] !== hash).map(([relative]) => relative)
    if (changed.length || digest(currentSources(root, ep)) !== releasedDigest) {
      result.status = 'PROTECTED_SOURCE_CHANGED'
      result.changed = changed
      result.next_action = '唯讀 attestation 期間 canonical 或來源被改；fail closed，不自動撤回，須跨模型人工裁定。'
      persist(); return result
    }
    const unsigned = ATTESTATION_STEPS.filter(label => !attested(label))
    const signedThisRun = label => regular(root, path.relative(root, files[label]))
      && singleLine(fs.readFileSync(fridayArtifactFileForPath(files[label]), 'utf8'), 'CARD_REVIEW_RUN_NONCE') === issuedNonces[label]
    const launcherSucceeded = label => result.steps.some(step => step.label === label && step.code === 0)
    if (unsigned.some(label => tried.includes(label) && launcherSucceeded(label) && signedThisRun(label))) {
      result.status = 'FINAL_DISPUTED'
      result.disputed_by = unsigned.filter(label => tried.includes(label) && launcherSucceeded(label) && signedThisRun(label))
      result.next_action = `升格後覆核 ${result.disputed_by.join('、')} 以本輪 nonce 明確退件或簽名不完整；canonical 不覆寫、不自動撤回，交跨模型人工處理。`
      persist(); return result
    }
    if (exhausted.length) {
      result.status = 'RELEASE_ATTESTATION_ATTENTION_REQUIRED'
      result.awaiting_attestation = unsigned
      result.automatic_retry_exhausted = exhausted
      result.next_action = `${exhausted.join('、')} 已達 ${MAX_ATTESTATION_AUTO_LAUNCHES} 次自動啟動上限；canonical 保留，不再重花模型費用，交 Code 查 launcher 與審核原文。`
      persist(); return result
    }
    if (unsigned.length && unsigned.every(label => tried.includes(label)
      && (!launcherSucceeded(label) || !signedThisRun(label)))) {
      result.status = 'RELEASE_FROZEN_AWAITING_ATTESTATION'
      result.awaiting_attestation = unsigned
      result.next_action = `發行已凍結，${unsigned.join('、')} 的 launcher 未交本輪有效原文；下一個 tick 只補 attestation，不重畫、不扣圖卡輪次；每方最多 ${MAX_ATTESTATION_AUTO_LAUNCHES} 次。`
      persist(); return result
    }
    if (unsigned.length) {
      result.status = 'FINAL_DISPUTED'
      result.disputed_by = unsigned
      result.next_action = `升格後的發行未獲 ${unsigned.join('、')} 唯讀簽核；canonical 不覆寫、不自動撤回。撤回屬破壞性裁決，須跨模型複審後人工處理。`
      persist(); return result
    }
    if (!transitioned) {
      const subjects = new Set(Object.values(files).map(file => singleLine(fs.readFileSync(fridayArtifactFileForPath(file), 'utf8'), 'REVIEW_SUBJECT_SHA256')))
      if (subjects.size !== 1) return receiptsBlocked('兩份當版復核簽的 scope subject 不同')
      if (!await exec('friday-release-source-transition', process.execPath, [...alignArgs,
        '--review-evidence', evidence['codex-release-attestation'], '--review-evidence', evidence['claude-release-attestation']])) {
        return receiptsBlocked('來源綁定的具名 scope transition 未記錄')
      }
    }
    let good = await verifyGates()
    // Inventory after the last await: an adopted draft can stale the sector verdict while gates run.
    result.sets = inspectSets(root, current)
    if (!result.sets.every(s => s.status === 'PRESENT_UNVERIFIED')) good = false
    if (digest(currentSources(root, ep)) !== releasedDigest) good = false
    if (subject !== cardSubject(root, ep, inventory.map(s => s.role))) good = false
    if (!releaseCompleted(root, ep, result.review_paths) || !releaseProvenanceSame(root, ep, result)) good = false
    result.status = good ? 'CARDS_VERIFIED' : 'REVIEW_REQUIRED'
    if (good) {
      result.last_verified_source_digest = releasedDigest
      result.verified_evidence_sha256 = releaseEvidenceHashes(root, ep, result.review_paths)
    }
    delete result.awaiting_attestation
    result.output_sha256 = cardHashes(root, ep, inventory.map(s => s.role))
    result.finished_at = new Date().toISOString()
    persist()
    return result
  }
  // A promotion that already started never goes back to rendering: resume the
  // producer and/or the attestations only, on the round that drew the draft.
  // --verify-reviewed resumes the same receipt; it never re-reads manual
  // signatures once canonical writing began.
  if (carouselReviewOnce && prior?.draft_acceptance) return await runSingleCarousel()
  if (releaseLane && !verifiedDigest && prior?.draft_acceptance && releaseStage(root, ep)) {
    attempt = prior.attempts
    result.draft_acceptance = prior.draft_acceptance
    for (const key of ['pre_release_source_sha256', 'process_settlement']) if (prior[key]) result[key] = prior[key]
    if (prior.status === 'FINAL_DISPUTED') {
      Object.assign(result, { status: 'FINAL_DISPUTED', disputed_by: prior.disputed_by, next_action: prior.next_action })
      persist(); return result
    }
    return await finishRelease(attempt)
  }
  // After recording, release may legitimately add forecast-contracts and
  // settlement that were not in the frozen research brief. Rebuilding that
  // brief against today's mutable canonical answers a different question and
  // incorrectly rejects the already-bound edition. The explicit reviewed-only
  // path has checked each bound immutable receipt and the method snapshots
  // directly; both reviewers also sign the exact current card snapshot.
  if (!companionRole && !verifyReviewedOnly && !((researchOnly && verifiedDigest) || adoptedResearchContinuation || fullContinuation) && !await exec('research-input-check', process.execPath, [path.join(root, 'tools/check-cowork-brief.mjs'), '--episode', ep, '--phase', 'research', '--check'])) {
    // The child log has the detailed failure, but latest.json and desktop
    // notifications are the actual operator surfaces. Re-run read-only only
    // on failure; never rebind a consumed brief or buy a model attempt.
    let detail
    try {
      const { checkCoworkBrief } = await import('./check-cowork-brief.mjs')
      detail = checkCoworkBrief({ podcastDir: root, episodeArg: ep, phase: 'research' })
    }
    catch (error) { detail = { errors: [`brief 診斷失敗：${error.message}`] } }
    result.input_errors = detail.errors ?? []
    result.input_error_count = result.input_errors.length
    const roles = [...new Set(result.input_errors.flatMap(error => [...error.matchAll(/role=([^\s]+)/gu)].map(match => match[1])))]
    result.next_action = roles.length
      ? `Code 核對 research brief 來源漂移：${roles.join('、')}；不要重抓行情或改已凍結 brief，先查當版來源與消費順序。`
      : `Code 查看 research-input-check 當輪 log 與 input_errors；不要重抓行情或改已凍結 brief。`
    result.status = 'INPUT_BLOCKED'; persist(); return result
  }
  if (!companionRole && !verifyReviewedOnly && !((researchOnly && verifiedDigest) || adoptedResearchContinuation || fullContinuation) && current.slotType === 'fri' && !await exec('research-output-check', process.execPath, [path.join(root, 'tools/check-cowork-staged.mjs'), '--episode', ep, '--phase', 'research', '--check'])) {
    result.status = 'INPUT_BLOCKED'; persist(); return result
  }
  if (!companionRole && current.slotType === 'fri' && Number(ep.slice(2)) >= 58) {
    const finalizationError = fridayFinalizationInputError(root, ep)
    if (finalizationError) {
      result.status = 'WAITING_CARD_INPUT'
      result.model_calls = 0
      result.waiting_inputs = [{ role: 'friday_carousel', label: '下週族群表態', missing: [finalizationError] }]
      result.next_action = `下週族群表態未取得 exact finalization：${finalizationError}。不啟動圖卡模型；Code 核對來源與既有 append-once 登記，不得重簽舊紀錄。`
      persist()
      return result
    }
    // A loose MISSED_ISSUANCE file is not authority. The post-deadline path
    // must prove the indexed exact bytes before accepting the blank Q1 card.
    if (verifyReviewedOnly || regular(path.join(root, ep), 'research-mainline-shadow-settlement.json')) {
      try {
        const index = read(path.join(root, 'data/strategy-evaluation/research-mainline-shadow-index.json'))
        const entry = resolveResearchMainlineEntry({ episode: ep, index })
        // A later outcome settlement may coexist with a valid prior issuance.
        // It is not the procedural MISSED authority for this card's Q1.
        if (entry?.issuance_ref) {
          const issuance = `${ep}/research-mainline-shadow-issuance.json`
          if (entry.issuance_ref.path !== issuance || !regular(root, issuance)
            || sha(path.join(root, issuance)) !== entry.issuance_ref.sha256) {
            throw Error('index 已登記 issuance，但當集發行檔缺失或 exact SHA 不符')
          }
        } else {
          result.process_settlement = loadVerifiedProcessTerminal({ podcastDir: root, episode: ep, entry }).settlement.status
        }
      } catch (error) {
        result.status = 'INPUT_BLOCKED'
        result.input_errors = [`研究主線漏發授權無法核對：${error.message}`]
        result.next_action = '先核對正式 index 與 settlement exact bytes；不得把未登記的漏發檔當 Q1 授權。'
        persist(); return result
      }
    }
  }
  if(carouselReviewOnce)return await runSingleCarousel()
  // After the automatic budget is exhausted, a scoped human repair can be
  // accepted without buying another model round. Both reviewers must sign the
  // exact current pixels and (from EP58) the exact current research snapshot.
  if (((prior?.attempts ?? 0) >= roundLimit || verifyReviewedOnly)
    && inventory.every(s => s.status === 'PRESENT_UNVERIFIED')) {
    const subject = cardSubject(root, ep, inventory.map(s => s.role))
    const candidates = [prior?.review_paths ?? [], [
      path.relative(root, path.join(jobDir, ...(reviewedRepair ? [`reviewed-repair-${reviewedRepair.plan.packet_sha256}`] : []), 'manual-claude-review.md')),
      path.relative(root, path.join(jobDir, ...(reviewedRepair ? [`reviewed-repair-${reviewedRepair.plan.packet_sha256}`] : []), 'manual-codex-review.md')),
    ]]
    // A post-deadline repair may add missing inputs, but changing an existing
    // card-only input requires path-by-path acknowledgement by both reviewers.
    // Keep the first pre-repair source map across retries; a failed gate must
    // not make the changed bytes look like the new baseline.
    const baselineMap = prior?.repaired_from ? prior.repaired_from.source_sha256
      : verifiedDigest ? null : prior?.source_sha256
    const before = baselineMap ?? {}
    const proven = verifyReviewedOnly && !verifiedDigest ? new Set([
      ...(boundResearchVerification?.postrelease_mutable_inputs ?? []).map(x => x.path),
      ...read(briefPath).required_inputs.map(x => x.path),
      ...readActiveBoundMethodSnapshots({ podcastDir: root, episode: ep }).inputs.map(x => x.snapshot_path),
      ...(result.process_settlement ? [`${ep}/research-mainline-shadow-settlement.json`] : []),
    ]) : null
    const changes = proven ? [...new Set([...Object.keys(before), ...Object.keys(sourceHashes)])].sort()
      .filter(p => (before[p] ?? null) !== (sourceHashes[p] ?? null) && !proven.has(p)) : []
    if (proven) result.post_deadline_baseline = baselineMap ? 'pre_repair_receipt' : 'MISSING_ACK_ALL'
    result.post_deadline_source_changes = changes.map(p => ({ path: p, before: before[p] ?? null, after: sourceHashes[p] ?? null }))
    const acknowledged = file => changes.every(p => fs.readFileSync(fridayArtifactFileForPath(file), 'utf8').split(/\r?\n/u)
      .includes(`CARD_SOURCE_CHANGE_ACK: ${p} ${sourceHashes[p] ?? 'DELETED'}`))
    // EP60+ Friday, nothing canonical yet: two manual signatures can accept
    // only the exact *draft* (subject／source／draft projection). The runner
    // then writes the acceptance and enters the same producer + read-only
    // attestation path as an automatic round. No third drawing round, and an
    // automatic REJECT file is never read here.
    const [manualClaude, manualCodex] = candidates[1]
    if ((fullContinuation || (releaseLane && !releaseStage(root, ep))) && !verifiedDigest
      && [manualClaude, manualCodex].every(p => regular(root, p))) {
      if(futureFriday&&!fridayHasBoundRepairFinding(root,prior)){result.status='REPAIR_REQUIRED';result.reason='bound_real_defect_required';persist();return result}
      if(fullContinuation)attempt=prior?.attempts ?? 0
      const projectionDigest = draftProjectionDigest(root, ep)
      const owned = ['frozen-calls.json', 'forecast-contracts.json', 'published-calls.json'].map(name => `${ep}/${name}`)
        .concat(resolveFridayCardLifecycle(root, ep).receipt)
      const issues = [
        ...(fullContinuation || draftIsCurrent(root, ep) ? [] : ['card-data.json 不是 draft=true 的草稿']),
        ...owned.filter(p => !fullContinuation && sourceHashes[p] !== null && !revisionOwnedSourceMatches(revision, p, sourceHashes[p])).map(p => `${p} 在人工接受草稿前已存在`),
        ...[manualClaude, manualCodex].filter(p => !signedDraft(path.join(root, p), subject, sourceDigest, projectionDigest))
          .map(p => `${p} 未對當版草稿（CARD_SUBJECT／CARD_SOURCE／CARD_DRAFT_PROJECTION）簽 ACCEPT`),
        ...[manualClaude, manualCodex].filter(p => !acknowledged(path.join(root, p))).map(p => `${p} 缺 CARD_SOURCE_CHANGE_ACK`),
      ]
      if (!issues.length && current.slotType === 'fri' && producerIsBusy()) {
        result.status = 'WAITING_CARD_INPUT'
        result.model_calls = 0
        result.next_action = 'producer lock 仍由盤後或 release 原料交易持有；人工草稿簽收暫不升格，待交易結束由下一個 tick 重驗當版。'
        persist(); return result
      }
      let fresh = null
      try { fresh = digest(currentSources(root, ep)) } catch {}
      if (!issues.length && (fresh !== sourceDigest || cardSubject(root, ep, inventory.map(s => s.role)) !== subject
        || (!fullContinuation && draftProjectionDigest(root, ep) !== projectionDigest))) issues.push('人工簽收後來源、卡面或草稿投影又變動')
      if (issues.length) {
        result.status = 'REPAIR_REQUIRED'
        result.reason = 'manual_draft_acceptance_invalid'
        result.manual_draft_issues = issues
        result.next_action = `人工草稿簽收未成立，不升格、canonical 不寫：${issues.join('；')}。兩位審核者須對同一版草稿各自重簽；不買第三輪繪圖。`
        persist(); return result
      }
      // Human-provided manual review files are a repair request, not proof of
      // independent authorship. Before the irreversible producer promotion,
      // launch both models to confirm this exact draft with fresh nonces.
      const manualBinding = digest([subject, sourceDigest, projectionDigest])
      const confirmDir = reviewedRepair
        ? (await import('./lib/ep64-reviewed-repair-authority.mjs')).reviewedRepairConfirmDirectory(root, reviewedRepair, prior, manualBinding) : jobDir
      if (reviewedRepair) result.manual_draft_confirm_origin_repair_id = path.basename(confirmDir).slice('reviewed-repair-'.length)
      fs.mkdirSync(confirmDir, { recursive: true })
      const confirmFiles = Object.fromEntries(['claude', 'codex'].map(who =>
        [who, reviewedRepair && prior?.manual_draft_confirm_binding === manualBinding && prior?.manual_draft_confirm_provenance?.[who]?.review_path
          || path.relative(root, path.join(confirmDir, `manual-${who}-attested-${manualBinding.slice(0, 16)}.md`))]))
      if (result.manual_draft_confirm_binding !== manualBinding) {
        result.manual_draft_confirm_binding = manualBinding
        result.manual_draft_confirm_provenance = {}
        result.manual_draft_confirm_launches = {}
        persist()
      }
      if (prior?.reason === 'manual_draft_confirmation_rejected'
        && prior.manual_draft_confirm_binding === manualBinding) {
        result.status = 'REPAIR_REQUIRED'
        result.reason = 'manual_draft_confirmation_rejected'
        result.next_action = '本版草稿遭具名模型退件；不重問同一版、不升格。修草稿後雙方重新簽當版。'
        persist(); return result
      }
      const confirmed = result.manual_draft_confirm_provenance ??= {}
      const launchCounts = result.manual_draft_confirm_launches ??= {}
      const confirmationValid = who => {
        const item = confirmed[who]
        const file = confirmFiles[who]
        if (!item || item.launcher_code !== 0 || !regular(root, file)
          || sha(path.join(root, file)) !== item.review_sha256) return false
        const content = fs.readFileSync(fridayArtifactFileForPath(path.join(root, file)), 'utf8')
        return singleLine(content, 'REVIEWER') === (who === 'claude' ? 'Claude' : 'Codex')
          && singleLine(content, 'CARD_REVIEW_RUN_NONCE') === item.nonce
          && signedDraft(path.join(root, file), subject, sourceDigest, projectionDigest)
      }
      if (['claude', 'codex'].some(who => confirmed[who] && !confirmationValid(who))) {
        result.status = 'REPAIR_REQUIRED'
        result.reason = 'manual_draft_confirmation_changed'
        result.next_action = '人工草稿的模型確認原文已換版；不覆寫、不升格，先核對差異。'
        persist(); return result
      }
      for (const who of ['claude', 'codex']) {
        if (confirmationValid(who)) continue
        const label = `${who}-manual-draft-confirm`
        if ((launchCounts[who] ?? 0) >= MAX_ATTESTATION_AUTO_LAUNCHES) {
          result.status = 'MANUAL_DRAFT_ATTENTION_REQUIRED'
          result.reason = 'manual_draft_confirmation_launch_cap'
          result.next_action = `${who} 草稿覆核啟動已達 ${MAX_ATTESTATION_AUTO_LAUNCHES} 次；canonical 未寫，不再重花模型費用，交 Code 查明。`
          persist(); return result
        }
        if ((result.manual_draft_confirm_total_launches ?? 0) >= MAX_MANUAL_DRAFT_CONFIRM_TOTAL_LAUNCHES) {
          result.status = 'MANUAL_DRAFT_ATTENTION_REQUIRED'
          result.reason = 'manual_draft_confirmation_episode_cap'
          result.next_action = `本集人工草稿確認已達 ${MAX_MANUAL_DRAFT_CONFIRM_TOTAL_LAUNCHES} 次總啟動上限；不再重花模型費用，交 Code 查明。`
          persist(); return result
        }
        const nonce = crypto.randomBytes(16).toString('hex')
        if (reviewedRepair) confirmFiles[who] = path.relative(root, path.join(confirmDir, `manual-${who}-attested-${manualBinding.slice(0, 16)}-${nonce}.md`))
        const target = path.join(root, confirmFiles[who])
        const beforeSha = regular(root, confirmFiles[who]) ? sha(target) : null
        if (reviewedRepair && fs.existsSync(target)) throw Error('EP64_REVIEWED_REPAIR_CONFIRM_TARGET_EXISTS')
        const brief = path.join(confirmDir, `${label}-${prior?.attempts ?? 0}${reviewedRepair ? `-${nonce}` : ''}.md`)
        fs.writeFileSync(brief, `本集 ${ep} (${current.registry.air_date})，cwd=${root}。你是 ${who === 'claude' ? 'Claude' : 'Codex'}，${fullContinuation ? '只讀覆核全部三組當版成品；研究卡已由原 producer 凍結並受 research-import.json 保護。此輪只確認其餘兩組與研究卡合在一起的完整交付，禁止重畫、重簽研究 scope 原收據或修改來源。核對全部 PNG、HTML、card-data 與已凍結 projection，並核對' : '只讀覆核已修好的週五草稿，這是 canonical 升格前的獨立確認，不繪圖、不修改任何來源。核對四張 PNG、HTML、card-data、projection 與'} ${manualClaude}、${manualCodex} 的主張；對照當集正式研究主線，不拿前集代替。若不同意請在 ${target} 寫 REJECT 與理由。只有自己確實查完、接受當版才在 ${target} 寫唯一各行：CARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${subject}\nCARD_SOURCE_SHA256: ${sourceDigest}\nCARD_DRAFT_PROJECTION_SHA256: ${projectionDigest}\nREVIEWER: ${who === 'claude' ? 'Claude' : 'Codex'}\nCARD_REVIEW_RUN_NONCE: ${nonce}\n不得代另一位簽，也不得修改其他檔案。`, reviewedRepair ? { flag: 'wx' } : undefined)
        if (researchOnly || fullContinuation) {
          launchCounts[who] = (launchCounts[who] ?? 0) + 1
          result.manual_draft_confirm_total_launches = (result.manual_draft_confirm_total_launches ?? 0) + 1
          persist()
        }
        const launched = await exec(label, '/bin/bash', [path.join(workspaceRoot, `scripts/${who === 'claude' ? 'launch-claude.sh' : 'launch-codex.sh'}`), '--local', brief],
          workspaceRoot, who === 'claude' ? { ...process.env, ...CLAUDE_MODEL_ENV, CLAUDE_LOCAL_OUTPUT_FORMAT: 'json' } : process.env)
        if (!researchOnly && !fullContinuation) {
          launchCounts[who] = (launchCounts[who] ?? 0) + 1
          result.manual_draft_confirm_total_launches = (result.manual_draft_confirm_total_launches ?? 0) + 1
        }
        persist()
        const content = regular(root, confirmFiles[who]) ? fs.readFileSync(fridayArtifactFileForPath(target), 'utf8') : ''
        if (launched && content && sha(target) !== beforeSha
          && singleLine(content, 'REVIEWER') === (who === 'claude' ? 'Claude' : 'Codex')
          && singleLine(content, 'CARD_REVIEW_RUN_NONCE') === nonce
          && singleLine(content, 'CARD_REVIEW_VERDICT') === 'REJECT') {
          result.status = 'REPAIR_REQUIRED'
          result.reason = 'manual_draft_confirmation_rejected'
          result.next_action = `${who} 具名退回當版草稿；canonical 未寫。同一版不重買模型，修正後重新核對。`
          persist(); return result
        }
        if (!launched || !content || sha(target) === beforeSha
          || singleLine(content, 'REVIEWER') !== (who === 'claude' ? 'Claude' : 'Codex')
          || singleLine(content, 'CARD_REVIEW_RUN_NONCE') !== nonce
          || !signedDraft(target, subject, sourceDigest, projectionDigest)) {
          result.status = 'REPAIR_REQUIRED'
          result.reason = 'manual_draft_confirmation_missing'
          result.next_action = `${who} 未交本輪獨立草稿確認；canonical 未寫，下個 tick 只補此確認，最多 ${MAX_ATTESTATION_AUTO_LAUNCHES} 次。`
          persist(); return result
        }
        if (digest(currentSources(root, ep)) !== sourceDigest
          || cardSubject(root, ep, inventory.map(s => s.role)) !== subject
          || (!fullContinuation && draftProjectionDigest(root, ep) !== projectionDigest)) {
          result.status = 'PROTECTED_SOURCE_CHANGED'
          result.next_action = `${who} 草稿覆核期間來源或卡面換版；不升格，兩方須重新核對當版。`
          persist(); return result
        }
        confirmed[who] = { launcher_code: 0, nonce, review_sha256: sha(target), ...(reviewedRepair ? { review_path: confirmFiles[who] } : {}) }
        persist()
      }
      if (!['claude', 'codex'].every(confirmationValid)) {
        result.status = 'REPAIR_REQUIRED'
        result.reason = 'manual_draft_confirmation_missing'
        persist(); return result
      }
      const value = { schema_version: DRAFT_ACCEPTANCE_SCHEMA, episode: ep, attempt: prior?.attempts ?? 0,
        origin: 'manual_after_automatic_rounds', subject, output_sha256: cardHashes(root, ep, inventory.map(s => s.role)),
        source_digest: sourceDigest, source_sha256: sourceHashes,
        draft_projection: draftProjectionBinding(root, ep), draft_projection_digest: projectionDigest,
        reviews: [confirmFiles.claude, confirmFiles.codex],
        ...(researchOnly ? {lane:'research-card',role:RESEARCH_CARD_ROLE,
          review_provenance:Object.fromEntries(['claude','codex'].map(who=>[confirmFiles[who],confirmed[who]]))} : {}) }
      const bytes = `${JSON.stringify(value, null, 2)}\n`
      // Content-addressed and write-once: a retry after a producer block
      // reuses the same receipt; a different receipt under this name is foreign.
      const acceptance = path.join(jobDir, `draft-acceptance-manual-${digest([subject, sourceDigest, projectionDigest]).slice(0, 16)}.json`)
      try { fs.writeFileSync(acceptance, bytes, { flag: 'wx' }) }
      catch (error) {
        if (error.code !== 'EEXIST' || fs.readFileSync(fridayArtifactFileForPath(acceptance), 'utf8') !== bytes) {
          result.status = 'REPAIR_REQUIRED'
          result.reason = 'manual_draft_acceptance_invalid'
          result.next_action = `${path.relative(root, acceptance)} 已存在但內容與當版人工簽收不同（${error.code ?? error.message}）；不覆寫、不升格，須人工裁定。`
          persist(); return result
        }
      }
      attempt = prior?.attempts ?? 0
      result.draft_acceptance = path.relative(root, acceptance)
      result.draft_review_paths = [confirmFiles.claude, confirmFiles.codex]
      persist()
      if (fullContinuation) {
        const good=await verifyGates() && digest(currentSources(root,ep))===sourceDigest
          && cardSubject(root,ep,inventory.map(s=>s.role))===subject
          && inspectSets(root,current).every(s=>s.status==='PRESENT_UNVERIFIED')
        result.status=good?'CARDS_VERIFIED':'REVIEW_REQUIRED'
        result.review_paths=[confirmFiles.claude,confirmFiles.codex]
        result.output_sha256=cardHashes(root,ep,inventory.map(s=>s.role))
        if(good){result.last_verified_source_digest=sourceDigest;result.verified_evidence_sha256=releaseEvidenceHashes(root,ep,result.review_paths)}
        result.finished_at=new Date().toISOString();persist();return result
      }
      return await finishRelease(attempt)
    }
    const reviews = candidates.find(paths => paths.length === 2
      && paths.every(p => regular(root, p) && acknowledged(path.join(root, p)))
      && paths.every(p => regular(root, p) && signedReview(path.join(root, p), subject, sourceDigest, sourceBoundReview(ep)))
      && (sourceBoundReview(ep) || sourcesSame)
      && (!releaseLane || (releaseCompleted(root, ep, paths) && releaseProvenanceSame(root, ep, prior))))
    if (reviews) {
      const good = await verifyGates()
        && digest(currentSources(root, ep)) === sourceDigest
        && cardSubject(root, ep, inventory.map(s => s.role)) === subject
      if (verifyReviewedOnly) {
        try { result.bound_research_verification = await verifyBoundCardResearchInputs(root, ep, verifySelectionReport) }
        catch (error) {
          result.status = 'INPUT_BLOCKED'
          result.input_errors = [error.message]
          persist(); return result
        }
      }
      // Inventory after the last await (gates, research verification), right before the receipt.
      result.sets = inspectSets(root, current)
      if (good && result.sets.every(s => s.status === 'PRESENT_UNVERIFIED')) {
        result.status = 'CARDS_VERIFIED'
        result.last_verified_source_digest = sourceDigest
        result.output_sha256 = cardHashes(root, ep, inventory.map(s => s.role))
        result.review_paths = reviews
        if (releaseLane) result.verified_evidence_sha256 = releaseEvidenceHashes(root, ep, reviews)
        result.finished_at = new Date().toISOString()
        persist()
        return { ...result, status: 'ALREADY_VERIFIED' }
      }
    }
  }
  if (verifiedDigest && prior.input_sha256 === inputSha && sourcesSame) {
    const hashes = cardHashes(root, ep, inventory.map(s => s.role))
    const subject = digest(hashes)
    const reviews = prior.review_paths ?? []
    const same = Object.keys(hashes).length > 0 && digest(hashes) === digest(prior.output_sha256)
      && inventory.every(s => s.status === 'PRESENT_UNVERIFIED')
      && reviews.length === 2 && reviews.every(p => regular(root, p) && signedReview(path.join(root, p), subject, sourceDigest, sourceBoundReview(ep)))
      && (!releaseLane || (releaseCompleted(root, ep, reviews) && releaseProvenanceSame(root, ep, prior)))
    result.status = same && await verifyGates() ? 'CARDS_VERIFIED' : 'OUTPUT_CHANGED_REVIEW_REQUIRED'
    if (digest(currentSources(root, ep)) !== digest(sourceHashes)) result.status = 'INPUT_CHANGED_REVIEW_REQUIRED'
    if (digest(cardHashes(root, ep, inventory.map(s => s.role))) !== subject) result.status = 'OUTPUT_CHANGED_REVIEW_REQUIRED'
    result.sets = inspectSets(root, current)
    if (result.status === 'CARDS_VERIFIED' && !result.sets.every(s => s.status === 'PRESENT_UNVERIFIED')) result.status = 'OUTPUT_CHANGED_REVIEW_REQUIRED'
    if (result.status === 'CARDS_VERIFIED') Object.assign(result, {
      output_sha256: hashes, review_paths: reviews, last_verified_source_digest: sourceDigest,
      ...(releaseLane ? { verified_evidence_sha256: releaseEvidenceHashes(root, ep, reviews) } : {}),
    })
    persist()
    return { ...result, status: result.status === 'CARDS_VERIFIED' ? 'ALREADY_VERIFIED' : result.status }
  }
  if (verifiedDigest && prior?.status !== 'CARDS_VERIFIED' && !verifyReviewedOnly) {
    result.status = 'REVIEW_REQUIRED'
    result.next_action = '圖卡曾驗收，但輸入版本或重驗狀態未能直接復原；先核對來源與雙方當版簽名，不自動重買模型。'
    persist()
    return result
  }
  // Explicit after-air-date reconciliation may only consume already-rendered,
  // independently signed exact bytes. Never fall through to the model path.
  if (verifyReviewedOnly) {
    result.status = 'REPAIR_REQUIRED'
    result.reason = 'reviewed_card_receipt_not_verified'
    result.next_action = result.post_deadline_source_changes?.length
      ? `補驗前已存在的卡片來源換版：${result.post_deadline_source_changes.map(x => `${x.path} → ${x.after ?? 'DELETED'}`).join('、')}。兩位審核者須各自逐檔寫 CARD_SOURCE_CHANGE_ACK，並重簽當版卡圖／總來源 SHA；此入口不呼叫模型。`
      : '圖卡缺件、當版雙方簽名或 gate 未通過；先定點修復再重簽。此入口不會呼叫模型、也不代表已發布。'
    persist(); return result
  }
  // An episode gets at most two automatic paid rounds, even if its research or
  // output changes afterward. Otherwise every changed image reopens the budget.
  // Code can inspect the new version and repair it explicitly; the scheduler
  // must not silently buy a third review.
  const waiting = inventory.filter(s => s.status !== 'PRESENT_UNVERIFIED' && s.input_missing?.length)
  const actionable = inventory.filter(s => s.status !== 'PRESENT_UNVERIFIED' && !s.input_missing?.length)
  if ((prior?.attempts ?? 0) >= roundLimit && waiting.length) {
    result.status = 'WAITING_CARD_INPUT'
    result.model_calls = 0
    result.waiting_inputs = waiting.map(s => ({ role: s.role, label: s.label, missing: s.input_missing.map(p => `${ep}/${p}`) }))
    result.next_action = '圖卡模型額度已用完，但先決來源仍缺；來源正式核對後交 Code 定點修卡並重簽兩方當版審核，不自動購買第三輪。'
    persist(); return result
  }
  if ((prior?.attempts ?? 0) >= roundLimit) {
    result.status = 'REPAIR_REQUIRED'
    result.reason = 'automatic_review_budget_exhausted'
    result.next_action = fullContinuation
      ? `同集兩輪額度已用完。Code 只修剩餘兩組，保留研究卡與收據；以 node tools/run-podcast-card-job.mjs --full-episode-subject ${ep} 計算全三組 CARD_SUBJECT_SHA256、CARD_SOURCE_SHA256、CARD_DRAFT_PROJECTION_SHA256，兩位分別簽 ${path.relative(root,jobDir)}/manual-claude-review.md、manual-codex-review.md。下一個 tick 各叫一位真確認當版全三組，再跑完整 gates；不買第三輪繪圖，未知費用保留。`
      : releaseLane && !releaseStage(root, ep)
      ? `同集兩輪自動圖卡互審額度已用完，canonical 未寫入。Code 定點修草稿（card-data 維持 draft=true）後，兩位審核者分別在 ${path.relative(root,jobDir)}/manual-claude-review.md、manual-codex-review.md 對同一版草稿簽 CARD_SUBJECT_SHA256、CARD_SOURCE_SHA256、CARD_DRAFT_PROJECTION_SHA256（node tools/run-podcast-card-job.mjs --subject ${ep}）。下一個 tick 由 runner 寫接受收據、跑同一個 producer 升格與兩份唯讀當版復核，再跑 gate；不自動購買第三輪繪圖。`
      : '同集兩輪自動圖卡互審額度已用完；Code 定點修卡後，兩位審核者分別在 data/card-jobs/本集/manual-claude-review.md、manual-codex-review.md 簽當版 CARD_SUBJECT_SHA256；EP58 起還須簽 CARD_SOURCE_SHA256。下一個 tick 只跑 gate 驗收，不自動購買第三輪。'
    persist(); return result
  }
  // The last automatic round is reserved for a set that can actually be
  // completed. Waiting spends no attempt; the next tick after the upstream
  // file appears runs it. This never resets or adds rounds.
  // The first paid round may build independent sets in parallel, but never
  // spend it merely asking for a carousel whose scanner has not issued yet.
  if (waiting.length && (attempt >= roundLimit || actionable.length === 0)) {
    result.status = 'WAITING_CARD_INPUT'
    result.model_calls = 0
    result.waiting_inputs = waiting.map(s => ({ role: s.role, label: s.label, missing: s.input_missing.map(p => `${ep}/${p}`) }))
    result.next_action = `${attempt >= roundLimit ? '最後一輪' : '第一輪'}自動圖卡保留給有來源的工作：${waiting.map(s => `${s.label} 缺 ${s.input_missing.join('、')}`).join('；')}。`
      + `掃描器在播出日 20:00 前拒跑；本機 release 排程每五分鐘重試，20:00 後接住正式發行。若排程失敗，Code 才手動跑 /bin/bash tools/podcast-release-trigger.sh（同一把 producer lock）；產出後下一個 tick 自動接續，不重置額度。`
    persist(); return result
  }
  if (researchOnly) {
    const mainline = inspectMainline({podcastDir:root,now})
    if (!['ISSUED_VERIFIED','TERMINAL_VERIFIED'].includes(mainline.status) || mainline.episode !== ep) {
      result.status = 'INPUT_BLOCKED'; result.input_errors = [mainline.error ?? mainline.status]; persist(); return result
    }
  }
  if (current.slotType === 'fri' && producerIsBusy()) {
    result.status = 'WAITING_CARD_INPUT'
    result.model_calls = 0
    result.next_action = 'producer lock 仍由盤後或 release 原料交易持有，暫停付費圖卡模型；待交易結束再讀正式掃描與定案，下一個 tick 接續。'
    persist(); return result
  }
  // Inventory and source SHA were read before two subprocess checks. A failed
  // release may have rolled back finalization and unlocked in that interval.
  // Re-read exact source bytes after the lock probe, before buying the round.
  let freshSources
  try { freshSources = currentSources(root, ep) }
  catch (error) {
    result.status = 'WAITING_CARD_INPUT'
    result.model_calls = 0
    result.next_action = `圖卡原料正在變動（${error.message}）；不買模型，下個 tick 重驗。`
    persist(); return result
  }
  if (digest(freshSources) !== sourceDigest) {
    result.status = 'WAITING_CARD_INPUT'
    result.model_calls = 0
    result.next_action = '上游原料在來源檢查與圖卡啟動之間改版或回滾；不買模型，下個 tick 重新盤點當版。'
    persist(); return result
  }
  // Card production can call up to three model processes.  Fail before the
  // first paid call when the same Mac cannot safely create their temp files.
  // Do not consume an attempt or pretend the existing cards were reviewed.
  const disk = diskSpaceCheck()
  if (!disk?.ok) {
    result.status = 'WAITING_DISK_SPACE'
    result.model_calls = 0
    result.disk_space = disk ?? { ok: false }
    result.next_action = `磁碟可用空間低於門檻 ${disk?.min_free_bytes ?? 'unknown'} bytes；不叫模型，清理後由下一個 tick 重試。`
    persist()
    return result
  }
  result.attempts = attempt; result.status = 'RUNNING'; persist()
  let before = snapshot(root, ep, scopeOnly)
  const requirements = fullContinuation ? `本集三組全部複審。只產製 weekly_taiwan_watch、weekly_event_review；friday_carousel 及 research-import.json 所綁研究原件、收據、費用、QA 既有 scope 唯讀，不重畫、不重買。沿用原 manifest 增加剩餘兩組，shared receipt 只走既有 scope-extension 審查入口。` : waiting.length && attempt === 1
    ? `本集 ${ep} (${current.registry.air_date}) 第一輪只做有資料的缺件：${actionable.map(s => s.role).join('、')}。${waiting.map(s => `${s.role} 缺 ${s.input_missing.join('、')}`).join('；')}，這輪不得繪製、推定名單或拿前集代替。整集最終仍須交齊 ${inventory.map(s => s.role).join('、')}，缺料那組留到上游定案後的下一輪。`
    : `本集 ${ep} (${current.registry.air_date}) 的全部 ${inventory.length} 組圖卡：${inventory.map(s => s.role).join('、')}。`
  const releaseRound = releaseLane && !waiting.some(s => s.role === 'friday_carousel')

  const cardFormatReference = Number(ep.slice(2)) >= 58 && hasBoundSourceFreeze({ podcastDir: root, episode: ep })
    ? '當集 manifest 裡 card_format_system 的 snapshot_path' : 'card-format-system.md'
  let shared = `${methodRead}並看近期核准圖卡。\n${requirements}\n原料入口 ${briefPath}。Code 負責圖卡，本機 Claude Code 主筆寫稿，彼此獨立。禁止改任何廣播稿、標題敘述、主筆工作目錄、研究 brief、行情 canonical、registry、tools、排程、錄音；禁止 OCR、Notion、發布、git commit。只改本集圖卡及必要的卡面 manifest/scoped review。若共用 audience brief 修改會牽動寫稿，留下具體衝突，不代改。資料只取當期已驗證原料；絕不沿用前集數值或捏造新聞抓取時間、URL、核准、另一模型評語。缺觀點證據可明講缺口，不能亂選股或假造命中。用既有 renderer。每個 scope 都要實際圖片、貼文與來源對照。第一組完成後繼續其他組；本集 ${inventory.length} 組全部列入 manifest，再做全體收據。20 分鐘內完成本輪並在 ${jobDir} 留下具體待辦；不要複製大音檔或整個repo。\n`
    + (current.slotType === 'fri' ? `週五卡先完整讀 ${cardFormatReference} §4.1：Q1 只能投影正式 research-mainline issuance；缺發行紀錄不等於 CASH，禁止回退 scanner.main_ranking 或強迫每格兩檔。Q2–Q4 保留已核定 scanner 原名單及順序。渲染不得寫 frozen-calls.json、published-calls.json 或研究 issuance；公開卡不放內部策略門檻。${current.episode >= 60 ? 'EP58/下週族群風向/shot.mjs 是已發舊集的歷史 renderer，硬編 EP58 與 policy v1/v2，直接複製執行會拒絕 v3；只可參考版型，不得沿用集號、日期、政策白名單或 Monday-open 分組。新 renderer 須讀本集 issuance.policy_ref 與官方 TWSE 休市表：v3 進場為次週首個交易日開盤，出場為同週最後交易日收盤，週五休市就用週內最後開市日。card-data.generated_from 要綁 research-mainline-trading-calendar-<播出日>.json 的 SHA，prediction_sessions、prediction_calendar_note 與封面「下週＝」都按該原檔計算；正式 producer 會獨立重算，不接受同版文件互相抄日期。' : ''}${releaseRound ? `也不得寫 forecast-contracts.json。renderer 必須在卡資料夾輸出 draft-roster-projection.json（schema_version=${DRAFT_PROJECTION_SCHEMA}，episode、draft_roster、draft_contracts 與 card-data／HTML 同一次出卡 drafted_at，roster_source 綁本集 biaotai-scan exact bytes）。draft_contracts 必填 window、benchmark、evaluation_order、profile_snapshots；benchmark 須明寫本集已核定 contract profile／policy 的依據，不得自行補預設值；evaluation_order 必須 exact 使用 ${JSON.stringify(IMPLEMENTED_STEPS)}；selection_policy.hybrid_selection_authority 必須 exact mirror 本集 card-data.hybrid_selection_authority，空 contracts 也不省略這些 metadata。先用 render-friday-carousel-draft.mjs 驗完整投影，metadata 不全在開瀏覽器與寫圖前就會拒絕。card-data.draft=true、HTML 根節點保留 data-draft="true" data-release-ready="false"；三份 canonical 由 runner 的 prepare-friday-release 在雙方接受草稿之後才確定性升格；草稿階段可以重畫，模型不代寫 canonical、不手改升格後的檔。` : ''}卡②必須核對前週公開卡的母體，不能拿方法介紹冒充開獎；缺公開存證不能宣稱未發布。卡②時計只認 verdicts.computed.json 的 return_basis：v2 是「當週首個交易日開盤至週五收盤」，v3 是「當週首個交易日開盤至最後交易日收盤」；週五休市不停止選股，應依已驗官方日曆用週內最後開市日收盤，不得直接沿用 EP58 renderer 的「週一開盤」分組。週曆與交易日分開，休市日不當成交／收盤日。事件公布時間若晚於卡面要做決策的截止時間，不得寫成該決策的原因；大盤外資總額只代表總體風險，不替單一產業的買盤和獲利下結論。封面先找出當期兩項已驗事實的矛盾，避免只列事件目錄或看漲說漲。\n` : '')
    + (current.slotType === 'fri' && current.episode >= 60 ? '封面週期行依 §4.1 使用 M/D – M/D，也可用完整 ISO 日期；兩端都必須對應官方日曆重算的本集預測窗，不可把休市日當收盤日。\n' : '')
    + `圖卡不讀未定稿口吻；當集主張以已綁 research-pack 為準；canonical thesis 若存在，只核對是否一致，不拿它當等卡前置件。已完成 scope 只修受影響部分。審核原文末附唯一一行 CARD_REVIEW_VERDICT: ACCEPT 或 REJECT，並附工具實算：node tools/run-podcast-card-job.mjs --subject ${ep}（cwd=${root}），輸出 CARD_SUBJECT_SHA256${sourceBoundReview(ep) ? ' 與 CARD_SOURCE_SHA256，兩行都須照實簽入' : ''}${releaseLane ? '；週五草稿另輸出 CARD_DRAFT_PROJECTION_SHA256，草稿簽也要照實簽入這一行' : ''}；只有全部問題解決、自己實際看過最終圖才簽 ACCEPT。\n`
  // The common sentence above predates v3. Reusing EP58's hard-coded Friday
  // renderer would contradict the same brief's policy/calendar requirements.
  if (current.slotType === 'fri' && current.episode >= 60) {
    shared = shared.replace('用既有 renderer。',
      '週五「下週族群表態」先依本集正式 policy_ref、官方交易日曆與研究發行紀錄產出當集 card-data.json、draft-roster-projection.json；另建 render-options.json（schema_version=friday-carousel-render-options-v1、episode、revealWindows、closedDayNames、revealCorrection；開獎窗照 definition-lock，休市名稱照官方日曆，無更正填 null）。從 podcast 根執行 node tools/render-friday-carousel-draft.mjs --episode ' + ep + ' 產四頁 HTML／PNG／240 縮圖及 render-qa 收據，失敗就修當集輸入，不複製 EP58/下週族群風向/shot.mjs，也不重寫每集渲染程式。此 CLI 只證視覺草稿，不能代替 check-card-qa、雙方實看、正式升格與發布回執；不得拿 DRAFT_VISUAL_QA_PASS 冒充整組圖卡完成。')
  }
  // R061: the Wednesday sector verdict comes from the adopted draft, written by the producer.
  const sectorVerdictRound = current.slotType === 'wed' && current.episode >= SECTOR_VERDICT_OUTPUT_SINCE
  if (sectorVerdictRound) shared += `${sectorVerdictInstruction(ep, `EP${current.episode}`)}\n`
  if (waiting.length && attempt === 1) shared = shared.replace(`第一組完成後繼續其他組；本集 ${inventory.length} 組全部列入 manifest，再做全體收據。`, '只完成本輪有來源的 scope；缺上游組不繪製、不登記為已完成，整集收據維持未完成。')
  if (fullContinuation) shared += `\n簽名工具改用 node tools/run-podcast-card-job.mjs --full-episode-subject ${ep}；簽全部三組，不能沿用 research scope 簽名。不得執行 Friday renderer 或改研究 scope 收據；新增 scope 按既有 check-card-source-alignment --scope-extend 雙方確認。\n`
  if (scopeOnly) shared += `\n固定獨立scope ${scopeRole}；只產製或簽這一組，不讀 draft.md、broadcast-script.md 或 title。所有 check-card-source-alignment/check-card-process/check-visual-signoff/check-card-qa 命令須附 --research-role ${scopeRole}（包含 --record 與 --init）。保留完整 deliverables 其餘角色，不能縮整集母體。四頁各實看 1080 與 240，原件雙審、source-freeze、日曆、mainline、QA 一項不省。\n`
  const producerBrief = path.join(jobDir, `producer-${attempt}.md`)
  if(companionRole) shared = `${methodRead}\n本集 ${ep} ${current.registry.air_date} 只產製 ${companionRole}（${seriesProfile(companionRole).seriesDirName}）。原料是${briefPath}及已seal的cowork/staged/research-pack.md、event-forward-register/event-review-verdicts與required_inputs exact原件。不得等稿件、title、carousel、selection或issuance。禁止修改任何稿件、研究來源、registry、tools、排程、已錄/已發布事實。不得捏造新聞、數字、抓取時間、reviewers或批准。\n在本組canonical目錄建立calendar-feed/calendar/editorial及source-map，editorial.review保持pending/reviewers=[]/approved_at=null；由既有collect-weekly-taiwan-watch-calendar、build-weekly-taiwan-watch --stage review、render-weekly-taiwan-watch --stage review出同版1080/240草稿；使用--episode ${ep} --series-dir ${ep}/${seriesProfile(companionRole).seriesDirName}。deliverables只合併本role descriptor，保留其他role原樣。卡面逐數字核原件，兩位只各簽自己的真內容審核；不得預填另一位批准或用final gate缺pending批准當內容缺陷。正式升格/四個--research-role ${companionRole} gates由受控producer在雙簽之後處理，本輪不假稱正式。\n審核原文放${jobDir}/claude-review-${attempt}.md；末行CARD_REVIEW_VERDICT: ACCEPT或REJECT，並用node tools/run-podcast-card-job.mjs --friday-scope-subject ${ep} ${companionRole}照實簽CARD_SUBJECT_SHA256及CARD_SOURCE_SHA256。${fridayCardReviewInstructions(companionRole)}`
  if (futureFriday) shared += `\n${inventory.map(s=>fridayCardReviewInstructions(s.role)).join('\n')}\n內容review只一輪；REJECT時必寫 CARD_DEFECT: 路徑:定位與真缺陷，並附當版CARD_SUBJECT_SHA256/CARD_SOURCE_SHA256。任何script/title只屬另一條線，不得讀寫。`
  if(companionRole) shared=shared.replaceAll(`--subject ${ep}`,`--friday-scope-subject ${ep} ${companionRole}`)
  fs.writeFileSync(producerBrief, `${shared}\n你是 Claude Code 主責產製者。反駁只做一組/只跑gate算完成的想法。查看已完成部分避免重做，${waiting.length && attempt === 1 ? '完成本輪有來源的 scope；缺上游組等待下一輪' : '完成所有 scope'}。${attempt > 1 ? `先互讀 ${jobDir}/codex-review-${attempt - 1}.md，逐項同意或提出具體反證並解決分歧。` : ''}你只能記自己的審核，Codex 下一階段會獨立反證。最終原文寫 ${jobDir}/claude-review-${attempt}.md。`)
  if(companionRole) fs.writeFileSync(producerBrief,`${shared}\n你是Claude本組產製者；只記自己的真內容審核，不簽Codex，不提前批准。`)
  if (candidateReviewOnce) fs.writeFileSync(producerBrief, `${shared}
產製階段不作內容接受簽核。只依當版已seal研究準備這一組pending editorial、card-data、source-map與原料；review.status=pending/reviewers=[]/approved_at=null。不要寫claude-review/codex-review/findings，不執行--sign/--record/--init或提前批准。runner會在你結束後固定最終版面候選，再讓Claude與Codex各獨立審一次。不得改稿件或其他scope。`)
  if(repairContract)fs.appendFileSync(producerBrief,`\n${repairContract.instructions}\n`)
  const produced = await exec('claude-card-production', '/bin/bash', [path.join(workspaceRoot, 'scripts/launch-claude.sh'), '--local', producerBrief], workspaceRoot, { ...process.env, ...CLAUDE_MODEL_ENV, CLAUDE_LOCAL_OUTPUT_FORMAT: 'json' })
  if (candidateReviewOnce && !produced) {
    const failed = result.steps.at(-1)
    result.status = failed?.code === 127 && failed.error ? 'LAUNCHER_UNAVAILABLE' : 'REVIEW_REQUIRED'
    result.reason = 'candidate_production_incomplete'
    result.next_action = '產製未成功；保留原用量與原件，尚未封候選，不購買內容審核。'
    result.model_calls = result.steps.filter(step => MODEL_STEPS.has(step.label)).length
    persist(); return result
  }
  // EP60+: the model renders a draft only. Both reviewers must accept the
  // exact draft before the deterministic producer writes anything canonical.
  // The draft card-data and projection are renderer outputs that the source
  // snapshot binds; drawing (or the reviewer redrawing) the draft may change
  // them and nothing else. Re-baseline on them only.
  const renderOwned = releaseRound ? new Set(Object.keys(draftProjectionBinding(root, ep))) : new Set()
  const rebaselineDraft = () => {
    const now = currentSources(root, ep)
    const drift = [...new Set([...Object.keys(now), ...Object.keys(sourceHashes)])].sort()
      .filter(p => (now[p] ?? null) !== (sourceHashes[p] ?? null) && !renderOwned.has(p))
    if (drift.length) return drift
    sourceHashes = now
    sourceDigest = digest(now)
    result.source_sha256 = now
    return []
  }
  if (releaseRound) {
    const touched = Object.entries(snapshot(root, ep, scopeOnly)).filter(([relative, hash]) => before[relative] !== hash).map(([relative]) => relative)
    const drift = touched.length ? [] : rebaselineDraft()
    if (touched.length || drift.length) {
      result.status = 'PROTECTED_SOURCE_CHANGED'
      result.changed = touched.length ? touched : drift; persist(); return result
    }
    persist()
  }
  if(candidateReviewOnce&&produced){
    if(repairContract)repairContract.verify()
    verifyResearchCardCompletion(root,ep)
    const fresh=currentSources(root,ep),prefix=`${ep}/${seriesProfile(companionRole).seriesDirName}/`
    const changed=[...new Set([...Object.keys(sourceHashes),...Object.keys(fresh)])].filter(n=>sourceHashes[n]!==fresh[n]&&!n.startsWith(prefix))
    if(changed.length){result.status='PROTECTED_SOURCE_CHANGED';result.changed=changed;persist();return result}
    sourceHashes=fresh;sourceDigest=digest(fresh);result.source_sha256=fresh
    if(repairContract){result.generation_production_complete=true;result.generation_production_output_sha256=cardHashes(root,ep,[companionRole])}
    persist()
  }
  let candidateReviewInstructions = null
  if(candidateReviewOnce){candidateReviewInstructions=await sealCompanionCandidate();if(!candidateReviewInstructions)return result;return await runCompanionFirstReviews(candidateReviewInstructions)}
  const reviewerBrief = path.join(jobDir, `reviewer-${attempt}.md`)
  // The reviewer needs an independent, current-version audit, not the
  // producer's full work order. EP58 spent more time re-reviewing than drawing.
  let reviewerContext = Number(ep.slice(2)) >= 60
    ? `${methodRead}\n本集 ${ep} (${current.registry.air_date}) 驗收範圍：${inventory.map(s => s.role).join('、')}；本輪缺上游者只記缺件，不補畫。原料入口 ${briefPath}。先看本輪實際圖片、card-data 與 ${cardFormatReference}${current.slotType === 'fri' ? ' §4.1' : ''}；有 source-map 的系列讀當版 source-map，週五族群風向沒有該檔時依 card-data.generated_from 及正式 issuance／settlement 逐項追到已驗來源與 SHA，不得要求它補一份不存在的 source-map。只查卡面實際主張及其關鍵反證，不重讀與卡面無關的整包原始檔，也不執行產製任務。四項分開下判斷：①每個數字／公司／日期與來源是否一致；②承諾的組數、正式發行名單及前週公開母體是否齊全；③交易日、政策版本與開獎期間是否正確；④逐張 1080／240 的可讀性、觀點與口吻。任何應有來源缺失、具體反證或卡面未看見即 REJECT，附檔名與定點修法；不得以省時為由略過既有 gate、改 SHA 或冒充實看。${current.slotType === 'fri' ? 'Q1 只認正式 research-mainline issuance；Q2–Q4 核對 final scanner。v3 以次週首個交易日開盤到同週最後交易日收盤，休市日不可當成交日；EP60+ 再用官方日曆與 resolveResearchMainlineExecutionWindow 獨立重算卡面的「下週＝」、card-data 與 contracts，不能只看它們互相一致。' : ''}禁止改廣播稿、標題敘述、研究 brief、canonical、registry、tools、排程、Notion 或已發圖卡。`
    : shared
  if (fullContinuation) reviewerContext += `\n全部三組複審；只讀已匯入的研究 scope；不得重畫。簽名工具 node tools/run-podcast-card-job.mjs --full-episode-subject ${ep}。新增 scope 使用既有 scope-extension 審查。`
  if (scopeOnly) reviewerContext += `\n固定獨立scope ${scopeRole}；所有來源／製程／視覺／QA gate（含 --record／--init）一律附 --research-role ${scopeRole}。不讀寫稿件，不要求另兩組完成，也不把 scope PASS 當成整集完成。`
  if(companionRole) reviewerContext = `${methodRead}\n只讀獨立核${ep}/${seriesProfile(companionRole).seriesDirName}的當版pending草稿與source-map/原件。逐數字、公司、日期、事件沿革與觀點核對；1080/240逐張實看。不得改圖/HTML/feed/calendar/editorial/card-data/manifest/來源，不因缺carousel/稿件/正式批准而重審其他scope；pending尚未正式，不能預填reviewers。內容四項通過才可ACCEPT，正式producer/gates另行處理。先寫自己的具名反證再讀Claude原文；真缺陷寫CARD_DEFECT: 檔案:定位與理由。原文${jobDir}/codex-review-${attempt}.md；簽名一律node tools/run-podcast-card-job.mjs --friday-scope-subject ${ep} ${companionRole}，照實簽CARD_SUBJECT_SHA256/CARD_SOURCE_SHA256及唯一CARD_REVIEW_VERDICT。不得冒簽另一人。`
  const sectorReviewNote = sectorVerdictRound
    ? `族群榜另核 ${ep}/card-verdict.json：定調字與定調句必須忠於已採用 ${ep}/draft.md 第一段族群榜口播，並綁當版稿與 sector-board.json 的 SHA；稿裡沒有的判斷、或族群榜是資料／presentation 模式，都要 REJECT。\n` : ''
  fs.writeFileSync(reviewerBrief, `${reviewerContext}\n${sectorReviewNote}你是 Codex 獨立卡面驗收者，先逐組用眼睛看實際 PNG/JPG 並核對數字、日期、來源與敘事，在 ${jobDir}/codex-review-${attempt}.md 先寫自己的暫定結論與具名反證；然後才讀 ${jobDir}/claude-review-${attempt}.md，逐項比對、修正或反駁並留痕，不得直接照抄 Claude 的結論。${releaseRound ? 'EP60+ 週五草稿這輪只審不改圖片、HTML、card-data 或 projection；有實質缺口就 REJECT 並寫明定點修法，下輪由產製者修，避免在另一位審核者看過後偷換草稿。' : '請實質反駁並只修圖卡需要修的地方。'}紀錄你的原文 ${jobDir}/codex-review-${attempt}.md；不得幫 Claude 簽名。Claude 產製程序成功=${produced}；失敗也先核對已交付再補缺件。跑既有來源綁定/visual/card-process/QA，審核不得只補收據。${releaseRound ? `EP60+ 週五草稿的三份本集收據不可沿用前集：只在雙方實際看過同一版、決定接受後，對缺收據或本輪改過的 scope 跑 node tools/check-card-process.mjs ${ep} --scope <scope> --init（此指令會重置該 scope 的人審欄位，不得對已驗未改的 scope 重跑），依 Claude 原文與你實際覆核填入真實 audited／reviewers／items；逐張實看 1080 與 240 後，對相應 scope 跑 node tools/check-visual-signoff.mjs ${ep} --sign Codex --scope <scope>；再跑 node tools/check-card-source-alignment.mjs ${ep} --record。任一收據或 gate 紅就記缺口，不得用舊集收據複製、手搬 SHA 或假簽。` : ''}若有實質分歧，記到該檔供下一輪 Claude 互讀回應。`)
  if(companionRole) fs.writeFileSync(reviewerBrief,`${reviewerContext}\n你是Codex獨立審核者；不修改草稿，先獨立核對再讀Claude結論。`)
  const futureReviewSubject = candidateReviewOnce ? digest(result.candidate_output_sha256) : futureFriday ? cardSubject(root, ep, inventory.map(s=>s.role)) : null
  if(futureFriday) fs.appendFileSync(reviewerBrief,'\n本輪唯讀，不改PNG/HTML/card-data/feed/calendar/editorial/source-map；真缺陷寫CARD_DEFECT與subject/source，不以改圖後請Claude再看作例行第三輪。')
  await exec('codex-card-review', '/bin/bash', [path.join(workspaceRoot, 'scripts/launch-codex.sh'), '--local', reviewerBrief], workspaceRoot)
  if (releaseRound) {
    const drift = rebaselineDraft()
    if (drift.length) {
      result.status = 'PROTECTED_SOURCE_CHANGED'
      result.changed = drift; persist(); return result
    }
  }
  const subject = cardSubject(root, ep, inventory.map(s => s.role))
  const projectionDigest = releaseRound ? draftProjectionDigest(root, ep) : null
  const accepted = file => releaseRound ? signedDraft(file, subject, sourceDigest, projectionDigest)
    : signedReview(file, subject, sourceDigest, sourceBoundReview(ep))
  let claudeReview = path.join(jobDir, `claude-review-${attempt}.md`)
  const codexReview = path.join(jobDir, `codex-review-${attempt}.md`)
  if (!futureFriday && accepted(codexReview) && !accepted(claudeReview)) {
    claudeReview = path.join(jobDir, `claude-final-review-${attempt}.md`)
    const confirm = path.join(jobDir, `confirm-${attempt}.md`)
    fs.writeFileSync(confirm, `${shared}\n唯讀複核Codex最後版本及 ${codexReview}，不再改圖。逐項同意或反駁；只有同意且實看最後成品才附 CARD_SUBJECT_SHA256: ${subject}${sourceBoundReview(ep) ? ` 與 CARD_SOURCE_SHA256: ${sourceDigest}` : ''}${releaseRound ? ` 與 CARD_DRAFT_PROJECTION_SHA256: ${projectionDigest}` : ''}。未解分歧不簽。原文寫 ${claudeReview}。`)
    await exec('claude-final-review', '/bin/bash', [path.join(workspaceRoot, 'scripts/launch-claude.sh'), '--local', confirm], workspaceRoot, { ...process.env, ...CLAUDE_MODEL_ENV, CLAUDE_LOCAL_OUTPUT_FORMAT: 'json' })
  }
  // spawn 本身失敗可證明模型沒啟動；wrapper 的一般 exit 127 不足以推定零成本。
  const modelSteps = result.steps.filter(s => ['claude-card-production', 'codex-card-review'].includes(s.label))
  if (modelSteps.length === 2 && modelSteps.every(s => s.code === 127 && s.error)) {
    result.attempts = prior?.attempts ?? 0
    result.status = 'LAUNCHER_UNAVAILABLE'; persist(); return result
  }
  if(futureFriday && cardSubject(root,ep,inventory.map(s=>s.role))!==futureReviewSubject) {result.status='REVIEW_REQUIRED';result.reason='readonly_reviewer_changed_outputs';persist();return result}
  const after = snapshot(root, ep, scopeOnly)
  const changed = Object.entries(before).filter(([relative, hash]) => after[relative] !== hash).map(([relative]) => relative)
  if (changed.length || digest(currentSources(root, ep)) !== digest(sourceHashes)) {
    result.status = 'PROTECTED_SOURCE_CHANGED'
    result.changed = changed; persist(); return result
  }
  result.sets = inspectSets(root, current)
  if (releaseRound) {
    result.draft_review_paths = [claudeReview, codexReview].map(p => path.relative(root, p))
    if(futureFriday){result.output_sha256=cardHashes(root,ep,inventory.map(s=>s.role));result.rejected_review_sha256=Object.fromEntries(result.draft_review_paths.filter(p=>regular(root,p)).map(p=>[p,sha(path.join(root,p))]))}
    const draftAccepted = result.sets.every(s => s.status === 'PRESENT_UNVERIFIED')
      && accepted(claudeReview) && accepted(codexReview)
      && subject === cardSubject(root, ep, inventory.map(s => s.role)) && projectionDigest === draftProjectionDigest(root, ep)
    if (!draftAccepted) {
      result.status = 'REVIEW_REQUIRED'
      result.reason = 'draft_review_rejected'
      result.review_paths = result.draft_review_paths
      result.next_action = '草稿未獲兩位審核者對同一版本（subject／source／draft projection）接受；canonical 未寫入，下一輪可重畫後重簽草稿。'
      result.finished_at = new Date().toISOString()
      persist(); return result
    }
    const acceptance = path.join(jobDir, `draft-acceptance-${attempt}.json`)
    fs.writeFileSync(acceptance, `${JSON.stringify({ schema_version: DRAFT_ACCEPTANCE_SCHEMA, episode: ep, attempt,
      subject, output_sha256: cardHashes(root, ep, inventory.map(s => s.role)),
      source_digest: sourceDigest, source_sha256: sourceHashes,
      draft_projection: draftProjectionBinding(root, ep), draft_projection_digest: projectionDigest,
      reviews: result.draft_review_paths, ...(researchOnly ? {lane:'research-card',role:RESEARCH_CARD_ROLE,
        review_provenance:Object.fromEntries(result.draft_review_paths.map(p=>[p,result.draft_review_provenance?.[p]??null]))} : {}) }, null, 2)}\n`, { flag: 'wx' })
    result.draft_acceptance = path.relative(root, acceptance)
    persist()
    return await finishRelease(attempt)
  }
  if(candidateReviewOnce) {
    result.draft_review_paths=[claudeReview,codexReview].map(file=>path.relative(root,file))
    result.review_paths=result.draft_review_paths
    try {
      const api=await import('./lib/friday-companion-promotion.mjs')
      api.verifyFridayCompanionCandidateReviews({podcastDir:root,episode:ep,role:companionRole,candidateManifest:result.candidate_manifest,
        trustedLedger:{episode:ep,source_sha256:sourceHashes,draft_review_paths:result.draft_review_paths,draft_review_provenance:result.draft_review_provenance}})
    } catch(error) {result.status='REVIEW_REQUIRED';result.reason='candidate_pair_rejected';result.input_errors=[error.message];persist();return result}
    result.status='COMPANION_PROMOTION_REQUIRED';persist()
    return await finishCompanionCandidate()
  }
  let good = result.sets.every(s => s.status === 'PRESENT_UNVERIFIED')
    && signedReview(claudeReview, subject, sourceDigest, sourceBoundReview(ep)) && signedReview(codexReview, subject, sourceDigest, sourceBoundReview(ep))
    && subject === cardSubject(root, ep, inventory.map(s => s.role))
  if(companionRole&&good) {
    const reviews=[claudeReview,codexReview].map(p=>path.relative(root,p))
    const provenance=Object.fromEntries(reviews.map(rel=>[rel,result.draft_review_provenance?.[rel]??null]))
    const real=reviews.every(rel=>provenance[rel]?.launcher_code===0&&provenance[rel]?.review_sha256===sha(path.join(root,rel)))
    if(!real){result.status='REVIEW_REQUIRED';result.reason='content_review_provenance_missing';persist();return result}
    const acceptance=path.join(jobDir,`companion-content-${digest([subject,sourceDigest])}.json`)
    const value={schema_version:'friday-companion-content-acceptance/v1',episode:ep,role:companionRole,subject,source_digest:sourceDigest,
      outputs:cardHashes(root,ep,[companionRole]),reviews,review_provenance:provenance}
    const raw=JSON.stringify(value,null,2)+'\n'
    try {fs.writeFileSync(acceptance,raw,{flag:'wx',mode:0o600})}catch(error){if(error.code!=='EEXIST'||fs.readFileSync(acceptance,'utf8')!==raw)throw error}
    result.status='COMPANION_PROMOTION_REQUIRED';result.reason='typed_release_stage_required';result.step='draft-accepted-awaiting-promotion';result.owner='release-proof-owner'
    result.draft_acceptance=path.relative(root,acceptance);result.draft_review_paths=reviews;result.output_sha256=cardHashes(root,ep,[companionRole]);result.finished_at=new Date().toISOString()
    result.next_action='兩位真內容審核已綁同版pending草稿；須由受控producer依typed等價證據升格approved並完成固定role四gate，不假approved或假ACCEPT。'
    persist();return result
  }
  if (!await verifyGates()) good = false
  result.sets = inspectSets(root, current)
  if (!result.sets.every(s => s.status === 'PRESENT_UNVERIFIED')) good = false
  if (digest(currentSources(root, ep)) !== digest(sourceHashes)) good = false
  if (subject !== cardSubject(root, ep, inventory.map(s => s.role))) good = false
  result.status = good ? 'CARDS_VERIFIED' : 'REVIEW_REQUIRED'
  if (good) {result.last_verified_source_digest = sourceDigest;if(fullContinuation||companionRole)result.verified_evidence_sha256=releaseEvidenceHashes(root,ep,[claudeReview,codexReview].map(p=>path.relative(root,p)),companionRole)}
  result.output_sha256 = cardHashes(root, ep, inventory.map(s => s.role))
  result.review_paths = [claudeReview, codexReview].map(p => path.relative(root, p))
  if(futureFriday)result.rejected_review_sha256=Object.fromEntries(result.review_paths.filter(p=>regular(root,p)).map(p=>[p,sha(path.join(root,p))]))
  result.finished_at = new Date().toISOString()
  persist()
  return result
  } catch (error) {
    if (['CARD_CHILD_PROCESS_ALIVE','FRIDAY_MODEL_DEADLINE_REACHED'].includes(error.message)) return read(path.join(jobDir, 'latest.json'))
    if (verifiedBeforeAttempt) {
      const failed = { ...base, ...(companionRole?{friday_scope_role:companionRole}:{}), status: 'REVIEW_REQUIRED', previously_verified: true,
        prior_status: verifiedBeforeAttempt.status,
        attempts: inFlight?.attempts ?? verifiedBeforeAttempt.attempts ?? 0,
        input_sha256: verifiedBeforeAttempt.input_sha256,
        source_sha256: verifiedBeforeAttempt.source_sha256,
        ...(inFlight?.source_sha256 ? { attempted_source_sha256: inFlight.source_sha256 } : {}),
        steps: inFlight?.steps ?? verifiedBeforeAttempt.steps ?? [],
        model_usage_history: inFlight?.model_usage_history ?? verifiedBeforeAttempt.model_usage_history ?? [],
        ...(inFlight?.active_child ? { active_child: inFlight.active_child } : {}),
        ...(inFlight?.pending_model_launch ? {pending_model_launch:inFlight.pending_model_launch} : {}),
        ...(inFlight?.model_usage_history_incomplete || verifiedBeforeAttempt.model_usage_history_incomplete
          ? { model_usage_history_incomplete: true } : {}),
        last_verified_source_digest: verifiedBeforeAttempt.last_verified_source_digest
          ?? digest(verifiedBeforeAttempt.source_sha256),
        effective_policy_ref: inFlight?.effective_policy_ref ?? verifiedBeforeAttempt.effective_policy_ref,
        output_sha256: verifiedBeforeAttempt.output_sha256,
        review_paths: verifiedBeforeAttempt.review_paths,
        previously_verified_at: verifiedBeforeAttempt.finished_at,
        input_errors: [`已驗收圖卡重驗中斷：${error.message}`],
        next_action: '核對當版來源、圖卡、雙方簽名及四個 gate；不得把中斷當成從未驗收，也不自動重買模型。' }
      try { persistState(statePath, failed) }
      catch (persistError) {
        throw Error(`已驗收圖卡重驗中斷，且回執無法保存：${error.message}；${persistError.message}`)
      }
      return failed
    }
    throw error
  } finally {
    try { fs.rmSync(workerLock, { recursive: true, force: false }) } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv[2] === '--reconcile' && /^ep\d+$/.test(process.argv[3] ?? '') && process.argv.length === 4) {
      console.log(JSON.stringify(reconcileOrphanedCardRun({ episode: process.argv[3] }), null, 2))
      process.exit(0)
    }
    if(process.argv[2]==='--full-episode-subject' && /^ep\d+$/u.test(process.argv[3]??'') && process.argv.length===4) {
      console.log(`CARD_SUBJECT_SHA256: ${cardSubject(DEFAULT_ROOT,process.argv[3],ROLES)}`)
      console.log(`CARD_SOURCE_SHA256: ${digest(fullCardSourceSnapshot(DEFAULT_ROOT,process.argv[3]))}`)
      console.log(`CARD_DRAFT_PROJECTION_SHA256: ${draftProjectionDigest(DEFAULT_ROOT,process.argv[3])}`)
      process.exit(0)
    }
    if (process.argv[2] === '--subject' && /^ep\d+$/.test(process.argv[3] ?? '') && process.argv.length === 4) {
      console.log(`CARD_SUBJECT_SHA256: ${cardSubject(DEFAULT_ROOT, process.argv[3])}`)
      if (sourceBoundReview(process.argv[3])) console.log(`CARD_SOURCE_SHA256: ${digest(cardSourceSnapshot(DEFAULT_ROOT, process.argv[3]))}`)
      if (releaseLaneFor(loadEpisodeContract({ podcastDir: DEFAULT_ROOT, episodeArg: process.argv[3] })) && draftIsCurrent(DEFAULT_ROOT, process.argv[3])) {
        console.log(`CARD_DRAFT_PROJECTION_SHA256: ${draftProjectionDigest(DEFAULT_ROOT, process.argv[3])}`)
      }
      process.exit(0)
    }
    if(process.argv[2]==='--friday-scope-subject'&&/^ep[1-9]\d*$/u.test(process.argv[3]??'')&&['weekly_taiwan_watch','weekly_event_review'].includes(process.argv[4])&&process.argv.length===5) {
      const ep=process.argv[3],role=process.argv[4]
      fridayScopeContext({episodeArg:ep,role})
      console.log(`CARD_SUBJECT_SHA256: ${cardSubject(DEFAULT_ROOT,ep,[role])}`)
      console.log(`CARD_SOURCE_SHA256: ${digest(fridayCompanionSourceSnapshot(DEFAULT_ROOT,ep,role))}`)
      process.exit(0)
    }
    if (process.argv[2] === '--friday-candidate-subject' && /^ep\d+$/u.test(process.argv[3] ?? '') && process.argv.length === 5) {
      const value=fridayCompanionCandidateSubject(DEFAULT_ROOT,process.argv[3],process.argv[4])
      console.log(`CARD_SUBJECT_SHA256: ${value.manifest_sha256}`)
      console.log(`CARD_SOURCE_SHA256: ${value.research_source_digest}`)
      console.log(`CARD_CANDIDATE_SOURCE_SHA256: ${value.source_digest}`)
      console.log(`CARD_RENDER_SCOPE_SHA256: ${digest(cardHashes(DEFAULT_ROOT,process.argv[3],[process.argv[4]]))}`)
      console.log(`CARD_CANDIDATE_MANIFEST: ${value.manifest_path}`)
      process.exit(0)
    }
    if (process.argv[2] === '--print-scoped-index' && /^ep\d+$/.test(process.argv[3] ?? '') && process.argv.length === 4) {
      process.stdout.write(cardMainlineIndexProjection(
        path.join(DEFAULT_ROOT, 'data/strategy-evaluation/research-mainline-shadow-index.json'), DEFAULT_ROOT,
        process.argv[3]))
      process.exit(0)
    }
    if (process.argv[2] === '--verify-reviewed' && /^ep\d+$/.test(process.argv[3] ?? '') && process.argv.length === 4) {
      const result = await runCardJob({ episodeArg: process.argv[3], verifyReviewedOnly: true })
      console.log(JSON.stringify(result, null, 2))
      if (!['ALREADY_VERIFIED', 'CARDS_VERIFIED'].includes(result.status)) process.exitCode = 1
    } else {
      if (process.argv.slice(2).some(a => a !== '--check')) throw new Error('只接受 --check 或 --verify-reviewed ep<N>；正式執行由排程與 OS lock 保護')
      const result = await runCardJob({ check: process.argv.includes('--check') })
      console.log(JSON.stringify(result, null, 2))
      if (['LAUNCHER_UNAVAILABLE', 'RELEASE_BLOCKED', 'RELEASE_FROZEN_AWAITING_ATTESTATION', 'FINAL_DISPUTED', 'INPUT_BLOCKED', 'WAITING_CARD_INPUT', 'WAITING_DISK_SPACE', 'PROCESS_WAITING', 'REPAIR_REQUIRED', 'REVIEW_REQUIRED', 'PROTECTED_SOURCE_CHANGED', 'SOURCE_DRIFT_REVIEW_REQUIRED', 'INPUT_CHANGED_REVIEW_REQUIRED', 'OUTPUT_CHANGED_REVIEW_REQUIRED'].includes(result.status)) process.exitCode = 1
    }
  } catch (error) { console.error(`CARD_JOB_BLOCKED ${error.message}`); process.exitCode = 2 }
}
