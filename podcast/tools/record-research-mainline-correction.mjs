#!/usr/bin/env node
// Back up the index before --write. Keep the ruling file and private inputs in
// the private workspace (never commit real picks/rulings/index to the public repo).
// Supports:
//   - CLOSED_CASH (sync `recordMainlineCorrection` retained for JP-68 tests)
//   - CLOSED_POSITIONS (async `recordMainlineCorrectionAsync`, collects official
//     open/close/ex-div evidence into the same correction folder and pins hashes)
//   - v4 issuance paired with an older episode's policy (e.g. EP84 v3) ONLY via
//     this correction path (`allowCrossPolicyCorrection: true`).
//   - Auto-build v4 issuance from received round + ambush-data via --from-round & --ambush-data.
//   - Idempotent rerun: identical episode + issuance SHA + status + ruling returns ALREADY_CORRECTED.
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { buildSettlement, withMainlineSettlementLock } from './settle-research-mainline.mjs'
import { checkProposedMainlineIndex, checkResearchMainlineStrategyState } from './check-research-mainline-strategy.mjs'
import { collectLockedScan, readMainlineScanCalls } from './collect-reveal-scan.mjs'
import { mainlineDailyFromScan } from './lib/reveal-daily-contract.mjs'
import { loadResearchMainlinePriceEvidenceResolver } from './lib/research-mainline-price-evidence.mjs'
import {
  extractPublishedPickCodes,
  loadResearchMainlineCalendarForIssuance,
  loadResearchMainlinePolicyLineage,
  expectedResearchMainlinePolicyEntry,
  readContainedEvidenceRef,
  verifyBackfillEvidenceMatchesIssuance,
  verifyDeliveryReceiptMatchesIssuance,
} from './lib/research-mainline-lineage.mjs'
import {
  DEFAULT_AMBUSH_CHECKER_REL,
  buildV4Issuance,
  isStrictIsoTimestamp,
  loadDriveRound,
  normalizeReceiptTimestamp,
  runAmbushPicksChecker,
  verifyAmbushDataManifest,
} from './lib/research-mainline-writer-picks.mjs'
import { confirmedDualMarketClosure } from './lib/market-closure.mjs'
import {
  CANONICAL_RESEARCH_MAINLINE_INDEX as INDEX,
  RESEARCH_MAINLINE_BACKFILL_KIND_POST_HOC,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
  RESEARCH_MAINLINE_MISSING_FIELDS_ALLOWED_EPISODE,
  RESEARCH_MAINLINE_MISSING_FIELDS_EARLIEST_RECORDED_AT,
  RESEARCH_MAINLINE_MISSING_FIELDS_MARKER,
  correctionPaths,
  effectiveMainlineEntries,
  isResearchMainlineTradingDay,
  normalizeMissingFieldsAllowed,
  normalizeResearchMainlineEpisode,
  researchMainlineSha256Bytes as sha,
  researchMainlineWeekFriday,
  researchMainlineWeekday,
  resolveResearchMainlineExecutionWindow,
  validateResearchMainlineIndex,
  validateResearchMainlineIssuance,
} from './lib/research-mainline-strategy.mjs'

const usage = `record-research-mainline-correction.mjs --episode epNN --status (CLOSED_CASH | CLOSED_POSITIONS) (--issuance <path> | --from-round rK --ambush-data <dir>) --ruling-file <path> [--received-review <path>] [--picks-file <path>] [--supersede <N>] (--dry-run | --write)
先備份帳本，先預覽再寫入。輸入路徑相對於工作目錄。
裁決檔 JSON 欄位為 ruling（沿用 amendment_authority.ruling）、issuance_produced_at（含時區）、issued_at_simulated（boolean）。
EP86 事後補登缺欄時（只限 ep86、CLOSED_POSITIONS、手寫 --issuance，最早 2027-01-08 14:00 Asia/Taipei），裁決檔須同時填寫 missing_fields_allowed、received_original_path、broadcast_card_path、published_audio_metadata_path。
v4 名單補登（如 EP84 配 v3 規則）僅允許走本改判工具；收據裡的收到時間必須早於進場日 09:00 Asia/Taipei，並與發行檔核對一致。
可用 --from-round rK --ambush-data <dir> 直接由收稿輪次與選股料組出 v4 發行檔（不須手寫 JSON）。
若發出去的名單與收到的那一輪不同，同時傳入 --received-review 與 --picks-file，兩邊雜湊都會留存，且會比對可解析的代號。
同一集、同一 status、同一裁示且四項來源雜湊（收據／自審檔／選股料說明檔／工具）相同時回 ALREADY_CORRECTED；內容不同時預設擋下，確定要再改判須加 --supersede <目前編號>。
CLOSED_POSITIONS 須已到出場日 14:00 Asia/Taipei；--resume 會沿用已存的行情證據，不重抓。`

const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')

function parseOptions(argv) {
  const { values } = parseArgs({ args: argv, options: {
    episode: { type: 'string' },
    status: { type: 'string' },
    issuance: { type: 'string' },
    'from-round': { type: 'string' },
    'ambush-data': { type: 'string' },
    'checker-tool': { type: 'string' },
    'ruling-file': { type: 'string' },
    'received-review': { type: 'string' },
    'picks-file': { type: 'string' },
    'reveal-episode': { type: 'string' },
    supersede: { type: 'string' },
    'dry-run': { type: 'boolean' },
    write: { type: 'boolean' },
    resume: { type: 'boolean' },
  } })
  const fromRound = Boolean(values['from-round'])
  if (
    !values.episode
    || (!values.issuance && !fromRound)
    || (values.issuance && fromRound)
    || (fromRound && !values['ambush-data'])
    || !values['ruling-file']
    || !['CLOSED_CASH', 'CLOSED_POSITIONS'].includes(values.status)
    || (values.resume && !values.write)
    || Boolean(values.write) === Boolean(values['dry-run'])
    || Boolean(values['received-review']) !== Boolean(values['picks-file'])
  ) throw Error(usage)
  return values
}

function readIndexBytes(indexFile) {
  if (fs.realpathSync(indexFile) !== indexFile) throw Error('index symlink')
  return fs.readFileSync(indexFile)
}

function requireExitWindow(now, exitDate) {
  const earliest = new Date(`${exitDate}T14:00:00+08:00`)
  if (now.getTime() < earliest.getTime()) {
    throw Error(`尚未到出場日 ${exitDate}(${researchMainlineWeekday(exitDate)}) 14:00 Asia/Taipei，禁止補登收盤結算`)
  }
}

/** @typedef {{ path: string, sha256: string }} ArtifactRef */
/** @typedef {{ missingFieldsAllowed: string[], backfillKind: string, evidenceRefs: { received_original_ref: ArtifactRef, broadcast_card_ref: ArtifactRef, published_audio_metadata_ref: ArtifactRef } }} BackfillRulingConfig */

/** @param {string} root @param {string} filePath @returns {ArtifactRef} */
function readReceivedReviewRef(root, filePath) {
  const bytes = fs.readFileSync(filePath)
  const rel = path.relative(root, fs.realpathSync(filePath)).split(path.sep).join('/')
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw Error('--received-review 必須位於 podcast 目錄內')
  return { path: rel, sha256: sha(bytes) }
}

/** @param {string} episode @param {any} issuance @param {BackfillRulingConfig | null} backfill */
function assertEp86MissingMarkerAuthorized(episode, issuance, backfill) {
  if (episode !== RESEARCH_MAINLINE_MISSING_FIELDS_ALLOWED_EPISODE || backfill) return
  for (const group of ['candidate_pool', 'calls']) {
    for (const [i, item] of (Array.isArray(issuance?.[group]) ? issuance[group] : []).entries()) {
      for (const [key, val] of Object.entries(item ?? {})) {
        if (val === RESEARCH_MAINLINE_MISSING_FIELDS_MARKER) {
          throw Error(`issuance.${group}[${i}].${key} 為「${RESEARCH_MAINLINE_MISSING_FIELDS_MARKER}」，裁決檔必須帶 missing_fields_allowed 與三份證據路徑`)
        }
      }
    }
  }
}

/** @param {{ root: string, rulingDoc: any, episode: string, status: string, fromRound: boolean }} options @returns {BackfillRulingConfig | null} */
function parseBackfillRulingConfig({ root, rulingDoc, episode, status, fromRound }) {
  const keys = ['missing_fields_allowed', 'received_original_path', 'broadcast_card_path', 'published_audio_metadata_path']
  if (!keys.some(k => Object.hasOwn(rulingDoc ?? {}, k) && rulingDoc[k] !== undefined)) return null
  if (episode !== RESEARCH_MAINLINE_MISSING_FIELDS_ALLOWED_EPISODE) throw Error(`missing_fields_allowed 只限 ${RESEARCH_MAINLINE_MISSING_FIELDS_ALLOWED_EPISODE} 事後補登，不得用於 ${episode}`)
  if (status !== 'CLOSED_POSITIONS') throw Error('missing_fields_allowed 只支援 CLOSED_POSITIONS，不支援 CASH')
  if (fromRound) throw Error('missing_fields_allowed 只支援手寫 --issuance，不得與 --from-round 並用')
  for (const k of keys) if (!Object.hasOwn(rulingDoc, k) || rulingDoc[k] === undefined) throw Error(`裁決檔缺少必填欄位 ${k}`)
  const missingFieldsAllowed = normalizeMissingFieldsAllowed(rulingDoc.missing_fields_allowed, 'ruling-file.missing_fields_allowed')
  const receivedOrig = readContainedEvidenceRef(root, rulingDoc.received_original_path, 'received_original_path')
  const broadcastCard = readContainedEvidenceRef(root, rulingDoc.broadcast_card_path, 'broadcast_card_path')
  const publishedAudio = readContainedEvidenceRef(root, rulingDoc.published_audio_metadata_path, 'published_audio_metadata_path')
  return {
    missingFieldsAllowed,
    backfillKind: RESEARCH_MAINLINE_BACKFILL_KIND_POST_HOC,
    evidenceRefs: { received_original_ref: receivedOrig.ref, broadcast_card_ref: broadcastCard.ref, published_audio_metadata_ref: publishedAudio.ref },
  }
}

function resolveRevealEpisode(root, sourceEpisode, entryDate, explicitReveal) {
  if (explicitReveal) return normalizeResearchMainlineEpisode(explicitReveal)
  const friday = researchMainlineWeekFriday(entryDate)
  const regPath = path.join(root, 'episode-registry.json')
  if (fs.existsSync(regPath)) {
    const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'))
    const matches = Object.entries(reg.episodes ?? {})
      .filter(([, row]) => row?.slot_type === 'fri' && row?.air_date === friday)
    if (matches.length === 1) return normalizeResearchMainlineEpisode(matches[0][0])
  }
  return sourceEpisode
}

function deriveCorrectionLock({ sourceEpisode, revealEpisode, issuance, issuanceRef, calendar }) {
  const { entry_date: start, exit_date: end } = issuance.execution
  const codes = issuance.calls.filter(call => call.kind === 'STOCK').map(call => String(call.stock_id))
  const day = new Date(`${start}T00:00:00Z`)
  // 改判要重建原結算基準，不含進場日，沿用發行時的日曆。
  while (true) {
    day.setUTCDate(day.getUTCDate() - 1)
    const iso = day.toISOString().slice(0, 10)
    if (calendar && !calendar.years.includes(day.getUTCFullYear())) {
      if (confirmedDualMarketClosure(issuance.selection_date)?.last_complete_session !== iso) {
        throw Error('mainline 改判缺跨年基準交易日原件')
      }
      break
    }
    if (!calendar || isResearchMainlineTradingDay(calendar, iso)) break
  }
  return {
    episode: revealEpisode.toUpperCase(),
    mainline_issuance_ref: issuanceRef,
    scoring_population: { source_episode: sourceEpisode.toUpperCase(), codes },
    evaluation_window: { start, end },
    price_window: {
      start_rule: 'previous_trading_session(evaluation_window.start)',
      start_expected: day.toISOString().slice(0, 10),
      end,
    },
  }
}

function parseSupersedeArg(raw) {
  if (raw == null) return null
  if (!/^0*[1-9]\d*$/u.test(raw)) {
    throw Error(`--supersede 格式不合法：${raw}（請填目前補登編號，例如 1 或 000001）`)
  }
  return Number(raw)
}

function v4ContentFingerprint(iss) {
  const refs = Array.isArray(iss?.source_refs) ? iss.source_refs : []
  const receipt = refs.find(r => r?.role === 'DELIVERY_RECEIPT')?.sha256 ?? null
  const review = refs.find(r => r?.role === 'CANDIDATE_REVIEW')?.sha256 ?? null
  const ambushManifest = refs.find(r => r?.role === 'AMBUSH_DATA' && path.posix.basename(String(r.path ?? '')) === '6-選股料-0-資料說明.json')?.sha256 ?? null
  const tool = iss?.selection_provenance?.verifier_tool_sha256
    ?? refs.find(r => r?.role === 'VERIFIER_TOOL')?.sha256
    ?? null
  const publishedPicks = refs.find(r => r?.role === 'PUBLISHED_PICKS')?.sha256 ?? null
  return { receipt, review, ambushManifest, tool, publishedPicks }
}

/**
 * @param {string} root
 * @param {any} index
 * @param {{
 *   episode: string,
 *   issuance: any,
 *   issuanceSha: string,
 *   status: string,
 *   ruling: any,
 *   supersede?: string | null,
 *   publishedPicksSha?: string | null,
 *   receivedReviewRef?: ArtifactRef | null,
 *   backfill?: BackfillRulingConfig | null,
 *   issuanceProducedAt?: string | null,
 *   issuedAtSimulated?: boolean | null,
 * }} options
 */
function checkExistingV4Correction(root, index, {
  episode,
  issuance,
  issuanceSha,
  status,
  ruling,
  supersede = null,
  publishedPicksSha = null,
  receivedReviewRef = null,
  backfill = null,
  issuanceProducedAt = null,
  issuedAtSimulated = null,
}) {
  // Retain existing JP-68 strict-monotonic-timestamp rejection for v1-v3 corrections.
  if (issuance?.contract_version !== RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4) return null
  const corrections = index.owner_corrections ?? []
  let existingIdx = -1
  for (let i = corrections.length - 1; i >= 0; i -= 1) {
    if (corrections[i]?.episode === episode) {
      existingIdx = i
      break
    }
  }
  const supersedeNum = parseSupersedeArg(supersede)
  if (existingIdx < 0) {
    if (supersedeNum !== null) {
      throw Error(`${episode} 尚未補登過，不應帶 --supersede ${supersede}`)
    }
    return null
  }
  const existing = corrections[existingIdx]
  const existingNum = existingIdx + 1
  const existingFolder = String(existingNum).padStart(6, '0')
  const isBackfillMode = Boolean(backfill) || Object.hasOwn(existing, 'missing_fields_allowed')
  const sameBackfill = isDeepStrictEqual(existing.missing_fields_allowed ?? null, backfill?.missingFieldsAllowed ?? null)
    && (existing.backfill_kind ?? null) === (backfill?.backfillKind ?? null)
    && isDeepStrictEqual(existing.received_original_ref ?? null, backfill?.evidenceRefs?.received_original_ref ?? null)
    && isDeepStrictEqual(existing.broadcast_card_ref ?? null, backfill?.evidenceRefs?.broadcast_card_ref ?? null)
    && isDeepStrictEqual(existing.published_audio_metadata_ref ?? null, backfill?.evidenceRefs?.published_audio_metadata_ref ?? null)
    && (!isBackfillMode || (
      existing.issuance_produced_at === issuanceProducedAt
      && existing.issued_at_simulated === issuedAtSimulated
      && (existing.published_picks_ref?.sha256 ?? null) === publishedPicksSha
      && isDeepStrictEqual(existing.received_review_ref ?? null, receivedReviewRef)
    ))
  const sameMeta = existing.status === status && isDeepStrictEqual(existing.ruling, ruling) && sameBackfill
  const sameExactBytes = existing.issuance_ref?.sha256 === issuanceSha
  let sameContentHashes = false
  if (!isBackfillMode && !sameExactBytes && existing.issuance_ref?.path) {
    const existingIssPath = path.join(root, existing.issuance_ref.path)
    if (fs.existsSync(existingIssPath)) {
      const existingIss = JSON.parse(fs.readFileSync(existingIssPath, 'utf8'))
      const fpOld = v4ContentFingerprint(existingIss)
      const fpNew = v4ContentFingerprint(issuance)
      const newPublished = fpNew.publishedPicks ?? publishedPicksSha
      sameContentHashes = Boolean(fpNew.receipt && fpNew.review && fpNew.ambushManifest && fpNew.tool)
        && fpNew.receipt === fpOld.receipt
        && fpNew.review === fpOld.review
        && fpNew.ambushManifest === fpOld.ambushManifest
        && fpNew.tool === fpOld.tool
        && newPublished === fpOld.publishedPicks
    }
  }
  // Layer 1: Content-based idempotency (independent of numbered folder path).
  if (sameMeta && (sameExactBytes || sameContentHashes)) {
    checkResearchMainlineStrategyState(root, episode)
    return { status: 'ALREADY_CORRECTED', episode, written: false, existing }
  }
  // Layer 2: Any different-content v4 re-correction requires explicit --supersede matching latest entry.
  if (supersedeNum === null) {
    throw Error(`這集已補登過，第 ${existingNum} 筆（${existingFolder}）；若確定要再改判，請加 --supersede ${existingNum}`)
  }
  if (supersedeNum !== existingNum) {
    throw Error(`--supersede ${supersede} 與目前這集最新補登編號不符（目前是第 ${existingNum} 筆，${existingFolder}）`)
  }
  return null
}

function validatePublishedPicksAgainstIssuance(publishedBytes, issuance) {
  const extracted = extractPublishedPickCodes(publishedBytes)
  if (!extracted.parseable) {
    return 'UNVERIFIED_FREEFORM'
  }
  const expectedCodes = (issuance.calls ?? []).filter(c => c.kind === 'STOCK').map(c => String(c.stock_id)).sort()
  if (!isDeepStrictEqual(extracted.codes, expectedCodes)) {
    throw Error(`--picks-file 代號 ${extracted.codes.join(',') || '空'} 與入帳代號 ${expectedCodes.join(',') || '空'} 不符`)
  }
  return 'MATCHED'
}

/**
 * @param {string} root
 * @param {any} index
 * @param {any} entry
 * @param {any} issuance
 * @param {BackfillRulingConfig | null} [backfill]
 * @param {string | null} [issuanceSha]
 */
function validateCrossPolicyIfV4(root, index, entry, issuance, backfill = null, issuanceSha = null) {
  if (issuance.contract_version !== RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4) {
    if (backfill) throw Error('missing_fields_allowed 只適用於 v4 發行檔')
    return { calendar: null }
  }
  const lineage = loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: index.active_policy_ref })
  const effective = expectedResearchMainlinePolicyEntry(lineage, {
    episode: entry.episode,
    selection_date: entry.selection_date,
  })
  const calendar = loadResearchMainlineCalendarForIssuance({ podcastDir: root, issuance })
  validateResearchMainlineIssuance(issuance, {
    policy: effective.policy,
    calendar,
    allowCrossPolicyCorrection: true,
    missingFieldsAllowed: backfill?.missingFieldsAllowed ?? null,
  })
  // M4: Verify actual DELIVERY_RECEIPT contents match issuance.
  const receiptRef = issuance.source_refs.find(r => r.role === 'DELIVERY_RECEIPT')
  if (!receiptRef) throw Error('v4 改判補登缺 DELIVERY_RECEIPT source_ref')
  const receiptRaw = fs.readFileSync(path.join(root, receiptRef.path))
  if (sha(receiptRaw) !== receiptRef.sha256) throw Error(`DELIVERY_RECEIPT SHA 不符：${receiptRef.path}`)
  verifyDeliveryReceiptMatchesIssuance({ receiptRaw, issuance })
  if (backfill) verifyBackfillEvidenceMatchesIssuance({ podcastDir: root, issuance, issuanceSha256: issuanceSha ?? '', evidenceRefs: backfill.evidenceRefs })
  return { calendar, policy: effective.policy }
}

function normalizeProducedAt(raw, issuance) {
  if (issuance?.contract_version === RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4 || !isStrictIsoTimestamp(raw)) {
    const normalized = normalizeReceiptTimestamp(raw)
    if (normalized) return normalized
  }
  return raw
}

function buildIssuanceFromRound({ root, index, entry, values, paths }) {
  const roundMatch = /^r?(0|[1-9]\d*)$/u.exec(values['from-round'] ?? '')
  if (!roundMatch) throw Error(`--from-round 格式不合法：${values['from-round']}`)
  const targetRevision = Number(roundMatch[1])
  const round = loadDriveRound(root, entry.episode, targetRevision)
  if (!round.ok) {
    throw Error(`無法載入 ${entry.episode} r${targetRevision}（最新為 r${round.latest_revision ?? '無'}）：${round.message ?? ''}`)
  }
  const newerRoundNotice = round.latest_revision != null && round.latest_revision > targetRevision
    ? `還有更新的 r${round.latest_revision}，這次用的是 r${targetRevision}`
    : null
  if (newerRoundNotice) {
    process.stderr.write(`${newerRoundNotice}\n`)
  }
  const dataAbs = path.resolve(values['ambush-data'])
  const dataRel = path.relative(root, dataAbs).split(path.sep).join('/')
  if (!dataRel || dataRel.startsWith('..') || path.isAbsolute(dataRel)) {
    throw Error('--ambush-data 必須位於 podcast 目錄內（例如 podcast/data/ambush-data/YYYY-MM-DD）')
  }
  const dataCheck = verifyAmbushDataManifest(dataAbs, dataRel)
  if (!dataCheck.ok) {
    const missingHint = dataCheck.missing?.length
      ? `；缺少檔案：${dataCheck.missing.join('、')}，請放到 ${dataRel}/`
      : `；請檢查資料夾 ${dataRel}/`
    throw Error(`選股料驗證失敗：${dataCheck.reason}${missingHint}`)
  }
  if (!dataCheck.financials_complete) {
    const failedLabels = (dataCheck.failed_financials ?? [])
      .map(s => String(s?.['欄位'] ?? s?.['原因'] ?? '未知財報來源'))
      .join('、')
    throw Error(`選股料財報不齊（更正工具不降級，請補齊後重跑）：${failedLabels || '季損益或月營收失敗'}；請將完整的 6-選股料-3-財報.csv 與 6-選股料-0-資料說明.json 放到 ${dataRel}/`)
  }
  const checkerTool = values['checker-tool'] ?? DEFAULT_AMBUSH_CHECKER_REL
  const reviewAbs = path.join(root, round.refs['candidate-review.md'].path)
  const scriptAbs = path.join(root, round.refs['broadcast-script.md'].path)
  const checked = runAmbushPicksChecker({
    podcastDir: root,
    dataDirAbs: dataAbs,
    reviewAbs,
    scriptAbs,
    checkerToolPath: checkerTool,
  })
  if (!checked.ok) {
    const first = checked.errors?.[0]
    throw Error(`核對未過（${checked.status}）：${first ? first.message : '未知錯誤'}`)
  }
  const expectedKind = values.status === 'CLOSED_CASH' ? 'CASH' : 'STOCK'
  if (checked.parsed.decision !== expectedKind) {
    throw Error(`--status=${values.status} 與稿件結果 ${checked.parsed.decision} 不符`)
  }
  const lineage = loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: index.active_policy_ref })
  const effective = expectedResearchMainlinePolicyEntry(lineage, {
    episode: entry.episode,
    selection_date: entry.selection_date,
  })
  const calRel = `${entry.episode}/research-mainline-trading-calendar-${entry.selection_date}.json`
  const calBytes = fs.readFileSync(path.join(root, calRel))
  const calendar = loadResearchMainlineCalendarForIssuance({
    podcastDir: root,
    issuance: {
      contract_version: RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
      source_refs: [{ role: 'CALENDAR', path: calRel, sha256: sha(calBytes) }],
    },
  })
  const rawExec = resolveResearchMainlineExecutionWindow({
    selectionDate: entry.selection_date,
    entryTiming: effective.policy.cadence.execution_timing,
    exitRule: effective.policy.calendar_contract.exit_rule,
    calendar,
  })
  const execution = {
    entry_date: rawExec.entry_date,
    entry_timing: effective.policy.cadence.execution_timing,
    exit_date: rawExec.exit_date,
    skipped_closed_dates: rawExec.skipped_closed_dates,
    friday_close_entry_allowed: false,
  }
  const toolCopyRel = `${paths.dir}/verifier-tool` + '.py'
  const extraFiles = new Map([[toolCopyRel, checked.tool_bytes]])
  const sourceRefs = [
    { role: 'CANDIDATE_REVIEW', path: round.refs['candidate-review.md'].path, sha256: round.refs['candidate-review.md'].sha256 },
    { role: 'BROADCAST_SCRIPT', path: round.refs['broadcast-script.md'].path, sha256: round.refs['broadcast-script.md'].sha256 },
    { role: 'DELIVERY_RECEIPT', path: round.receipt_ref.path, sha256: round.receipt_ref.sha256 },
    { role: 'CALENDAR', path: calRel, sha256: sha(calBytes) },
    { role: 'VERIFIER_TOOL', path: toolCopyRel, sha256: checked.tool_ref.sha256 },
    ...dataCheck.files.map(file => ({ role: 'AMBUSH_DATA', path: file.path, sha256: file.sha256 })),
  ]
  if (values['picks-file']) {
    const pubBytes = fs.readFileSync(values['picks-file'])
    sourceRefs.push({ role: 'PUBLISHED_PICKS', path: paths.publishedPicks, sha256: sha(pubBytes) })
  }
  // Major 4: Never invent a fake approval timestamp (e.g. selection_date 00:00).
  // Preserve the draft's actual value ('還沒' or real approval timestamp verbatim);
  // consent for backfill corrections is anchored in owner_corrections[].ruling.
  const issuance = buildV4Issuance({
    episode: entry.episode,
    sequence: entry.sequence,
    selectionDate: entry.selection_date,
    issuedAt: round.received_at,
    policyRef: effective.ref,
    execution,
    parsed: checked.parsed,
    revision: round.revision,
    receivedAt: round.received_at,
    issuedAtInferred: true,
    verifierToolSha256: checked.tool_ref.sha256,
    sourceRefs,
  })
  return { issuance, issuanceBytes: json(issuance), extraFiles, newerRoundNotice }
}

// Major 5: Verify pending-index.json with its last correction popped equals
// the current ledger byte-for-byte in JSON form so --resume never drops
// concurrent issuances, settlements, or other corrections.
function validateResumePendingIndex(pendingPath, currentIndex, { episode, status }) {
  if (!fs.existsSync(pendingPath) || fs.realpathSync(pendingPath) !== pendingPath || !fs.statSync(pendingPath).isFile()) {
    throw Error('invalid pending index')
  }
  const pendingIndex = JSON.parse(fs.readFileSync(pendingPath, 'utf8'))
  if (!Array.isArray(pendingIndex?.owner_corrections) || pendingIndex.owner_corrections.length === 0) {
    throw Error('pending index 缺少 owner_corrections，拒絕 --resume')
  }
  const pendingBase = structuredClone(pendingIndex)
  const row = pendingBase.owner_corrections.pop()
  if (pendingBase.owner_corrections.length === 0 && !Object.hasOwn(currentIndex, 'owner_corrections')) {
    delete pendingBase.owner_corrections
  }
  if (!json(pendingBase).equals(json(currentIndex)) || !isDeepStrictEqual(pendingBase, currentIndex)) {
    throw Error('pending index 拿掉最後一筆更正後與目前帳本不一致（中斷期間帳本已有其他入帳或更正），拒絕 --resume 覆蓋')
  }
  validateResearchMainlineIndex(pendingIndex, { previous: currentIndex })
  if (!row || row.episode !== episode || row.status !== status) {
    throw Error('pending index 與本次 --resume 目標不符')
  }
  return { pendingIndex, row }
}

// Review 3 Minor 3: Ensure --resume is invoked with identical inputs to the interrupted run.
/**
 * @param {{
 *   root: string,
 *   row: any,
 *   values: any,
 *   ruling: any,
 *   rawProducedAt: string,
 *   issuedAtSimulated: boolean,
 *   backfill?: BackfillRulingConfig | null,
 * }} options
 */
function verifyResumeInputsMatch({ root, row, values, ruling, rawProducedAt, issuedAtSimulated, backfill = null }) {
  const fail = detail => {
    throw Error(`中斷的那次內容不同，先用原來的內容收尾（pending index 對不上：${detail}）`)
  }
  const stagedIssPath = path.join(root, row.issuance_ref.path)
  if (!fs.existsSync(stagedIssPath) || fs.realpathSync(stagedIssPath) !== stagedIssPath || !fs.statSync(stagedIssPath).isFile()) {
    fail(`找不到已暫存的發行檔 ${row.issuance_ref.path}`)
  }
  const stagedIssRaw = fs.readFileSync(stagedIssPath)
  if (sha(stagedIssRaw) !== row.issuance_ref.sha256) {
    fail(`已暫存發行檔 ${row.issuance_ref.path} SHA-256 不符`)
  }
  const stagedIss = JSON.parse(stagedIssRaw.toString('utf8'))
  if (!isDeepStrictEqual(ruling, row.ruling)) fail('--ruling-file 的 ruling 與中斷那次不同')
  if (issuedAtSimulated !== row.issued_at_simulated) fail('--ruling-file 的 issued_at_simulated 與中斷那次不同')
  if (normalizeProducedAt(rawProducedAt, stagedIss) !== row.issuance_produced_at) {
    fail('--ruling-file 的 issuance_produced_at 與中斷那次不同')
  }
  if (!isDeepStrictEqual(backfill?.missingFieldsAllowed ?? null, row.missing_fields_allowed ?? null)) {
    fail('--ruling-file 的 missing_fields_allowed 與中斷那次不同')
  }
  if ((backfill?.backfillKind ?? null) !== (row.backfill_kind ?? null)) {
    fail('backfill_kind 與中斷那次不同')
  }
  for (const k of ['received_original_ref', 'broadcast_card_ref', 'published_audio_metadata_ref']) {
    if (!isDeepStrictEqual(backfill?.evidenceRefs?.[k] ?? null, row[k] ?? null)) fail(`--ruling-file 的 ${k.replace(/_ref$/, '_path')} 與中斷那次不同`)
  }
  if (values.issuance) {
    const gotSha = sha(fs.readFileSync(values.issuance))
    if (gotSha !== row.issuance_ref.sha256) fail('--issuance 內容雜湊與中斷那次不同')
  }
  if (values['from-round']) {
    const roundMatch = /^r?(0|[1-9]\d*)$/u.exec(values['from-round'] ?? '')
    if (!roundMatch) fail(`--from-round 格式不合法：${values['from-round']}`)
    const targetRevision = Number(roundMatch[1])
    if (stagedIss?.selection_provenance?.revision !== targetRevision) {
      fail(`輪次不同（本次 r${targetRevision}，中斷那次 r${stagedIss?.selection_provenance?.revision ?? '未知'}）`)
    }
    const round = loadDriveRound(root, row.episode, targetRevision)
    if (!round.ok) fail(`無法讀取 ${row.episode} r${targetRevision}：${round.message ?? ''}`)
    const refs = Array.isArray(stagedIss?.source_refs) ? stagedIss.source_refs : []
    const roleSha = role => refs.find(r => r?.role === role)?.sha256 ?? null
    if (round.refs['candidate-review.md'].sha256 !== roleSha('CANDIDATE_REVIEW')) fail('candidate-review.md 雜湊不同')
    if (round.refs['broadcast-script.md'].sha256 !== roleSha('BROADCAST_SCRIPT')) fail('broadcast-script.md 雜湊不同')
    if (round.receipt_ref.sha256 !== roleSha('DELIVERY_RECEIPT')) fail('receipt.json 雜湊不同')
    const dataAbs = path.resolve(values['ambush-data'])
    const dataRel = path.relative(root, dataAbs).split(path.sep).join('/')
    if (!dataRel || dataRel.startsWith('..') || path.isAbsolute(dataRel)) fail('--ambush-data 不在 podcast 目錄內')
    const dataCheck = verifyAmbushDataManifest(dataAbs, dataRel)
    if (!dataCheck.ok) fail(`--ambush-data 驗證失敗：${dataCheck.reason}`)
    const stagedData = refs.filter(r => r?.role === 'AMBUSH_DATA').map(r => ({ path: r.path, sha256: r.sha256 })).sort((a, b) => a.path.localeCompare(b.path))
    const currentData = dataCheck.files.map(f => ({ path: f.path, sha256: f.sha256 })).sort((a, b) => a.path.localeCompare(b.path))
    if (!isDeepStrictEqual(stagedData, currentData)) fail('--ambush-data 內容雜湊與中斷那次不同')
    const toolInput = values['checker-tool'] ?? DEFAULT_AMBUSH_CHECKER_REL
    const toolAbs = path.isAbsolute(toolInput) ? toolInput : path.join(root, toolInput)
    if (!fs.existsSync(toolAbs)) fail(`找不到核對工具 ${toolInput}`)
    const toolSha = sha(fs.readFileSync(toolAbs))
    const expectedToolSha = stagedIss?.selection_provenance?.verifier_tool_sha256 ?? roleSha('VERIFIER_TOOL')
    if (toolSha !== expectedToolSha) fail('核對工具雜湊與中斷那次不同')
  }
  const hadPublished = Boolean(row.published_picks_ref)
  const hasPublished = Boolean(values['picks-file'])
  if (hadPublished !== hasPublished) fail('--picks-file 有無與中斷那次不同')
  if (hasPublished) {
    if (sha(fs.readFileSync(values['picks-file'])) !== row.published_picks_ref.sha256) fail('--picks-file 雜湊不同')
    if (!isDeepStrictEqual(readReceivedReviewRef(root, values['received-review']), row.received_review_ref)) fail('--received-review 與中斷那次不同')
  }
}

function commitBundle({ root, indexFile, before, episode, paths, dir, pending, updated, bundle, values, row }) {
  if (!values.resume) checkProposedMainlineIndex(root, episode, updated, bundle)
  if (!values.write) return row
  withMainlineSettlementLock(indexFile, () => {
    const current = () => {
      if (!readIndexBytes(indexFile).equals(before)) throw Error('stale index，請核對原件')
    }
    current()
    const mode = fs.statSync(indexFile).mode & 0o777
    const readPending = () => {
      if (fs.realpathSync(pending) !== pending || !fs.statSync(pending).isFile()) throw Error('invalid pending index')
      return JSON.parse(fs.readFileSync(pending))
    }
    if (values.resume) {
      if (!isDeepStrictEqual(readPending(), updated)) throw Error('pending index 與帳本或本次輸入不符')
      checkProposedMainlineIndex(root, episode, updated)
      current()
      fs.renameSync(pending, indexFile)
      return
    }
    const parent = path.dirname(dir)
    if (!fs.existsSync(parent)) fs.mkdirSync(parent, { mode: 0o700 })
    if (fs.realpathSync(parent) !== parent || fs.existsSync(dir)) throw Error('更正目錄已存在，檢查 --resume')
    const staging = fs.mkdtempSync(path.join(path.dirname(indexFile), '.owner-correction-'))
    let published = false
    try {
      const staged = new Map()
      for (const [rel, raw] of bundle) {
        const file = path.join(staging, path.basename(rel))
        fs.writeFileSync(file, raw, { flag: 'wx', mode: 0o600 })
        staged.set(rel, fs.readFileSync(file))
      }
      const candidate = path.join(staging, path.basename(pending))
      fs.writeFileSync(candidate, json(updated), { flag: 'wx', mode: 0o600 })
      fs.chmodSync(candidate, mode)
      checkProposedMainlineIndex(root, episode, updated, staged)
      current()
      fs.renameSync(staging, dir)
      published = true
      current()
      fs.renameSync(pending, indexFile)
    } catch (error) {
      if (published) throw Error(error.message + '；保留 pending-index.json，核對後以 --resume 續作')
      throw error
    } finally {
      if (!published) fs.rmSync(staging, { recursive: true, force: true })
    }
  })
  return row
}

// Synchronous helper retained intact for existing JP-68 CLOSED_CASH tests.
export function recordMainlineCorrection(argv, podcastDir = path.resolve(import.meta.dirname, '..')) {
  const values = parseOptions(argv)
  if (values.status !== 'CLOSED_CASH' || values['from-round']) {
    throw Error('CLOSED_POSITIONS 或 --from-round 請改用 CLI 或 recordMainlineCorrectionAsync')
  }
  const root = fs.realpathSync(podcastDir)
  const episode = normalizeResearchMainlineEpisode(values.episode)
  const indexFile = path.join(root, INDEX)
  const before = readIndexBytes(indexFile)
  const index = validateResearchMainlineIndex(JSON.parse(before))
  const entry = effectiveMainlineEntries(index).find(item => item.episode === episode)
  if (!entry?.settlement_ref) throw Error('找不到已結算的週次')
  const issuanceBytes = fs.readFileSync(values.issuance)
  const issuance = JSON.parse(issuanceBytes)
  if (issuance.calls?.length !== 1 || issuance.calls[0]?.kind !== 'CASH') throw Error('需要一筆 CASH 名單')
  const rulingDoc = JSON.parse(fs.readFileSync(values['ruling-file'], 'utf8'))
  const { ruling, issuance_produced_at: rawProducedAt, issued_at_simulated } = rulingDoc
  parseBackfillRulingConfig({ root, rulingDoc, episode, status: values.status, fromRound: false })
  assertEp86MissingMarkerAuthorized(episode, issuance, null)
  const issuance_produced_at = normalizeProducedAt(rawProducedAt, issuance)
  const publishedPicksSha = values['picks-file'] ? sha(fs.readFileSync(values['picks-file'])) : null
  // Two-layer v4 idempotency + --supersede protection before creating a second row.
  const already = checkExistingV4Correction(root, index, {
    episode, issuance, issuanceSha: sha(issuanceBytes), status: values.status, ruling, supersede: values.supersede, publishedPicksSha,
  })
  if (already) return already
  validateCrossPolicyIfV4(root, index, entry, issuance)
  const paths = correctionPaths(index.owner_corrections?.length ?? 0)
  const dir = path.join(root, paths.dir)
  const pending = path.join(dir, 'pending-index.json')
  const resumeState = values.resume
    ? validateResumePendingIndex(pending, index, { episode, status: values.status })
    : null
  if (resumeState) {
    verifyResumeInputsMatch({ root, row: resumeState.row, values, ruling, rawProducedAt, issuedAtSimulated: issued_at_simulated })
  }
  const now = resumeState ? new Date(resumeState.row.recorded_at) : new Date(Date.now())
  const issuanceRef = { path: paths.issuance, sha256: sha(issuanceBytes) }
  const settlement = buildSettlement({ issuance, issuanceRef, now, priceEvidence: null })
  settlement.reason = '依本人改判追加空手結算，實際產出時間見更正紀錄。'
  const bytes = json(settlement)
  const extraRefs = {}
  const bundle = new Map([[paths.issuance, issuanceBytes], [paths.settlement, bytes]])
  let publishedCodeCheck = null
  if (values['picks-file']) {
    const publishedBytes = fs.readFileSync(values['picks-file'])
    publishedCodeCheck = validatePublishedPicksAgainstIssuance(publishedBytes, issuance)
    extraRefs.published_picks_ref = { path: paths.publishedPicks, sha256: sha(publishedBytes) }
    extraRefs.received_review_ref = readReceivedReviewRef(root, values['received-review'])
    extraRefs.published_picks_code_check = publishedCodeCheck
    bundle.set(paths.publishedPicks, publishedBytes)
  }
  const row = {
    episode, sequence: entry.sequence, replaces_settlement_ref: entry.settlement_ref,
    issuance_ref: issuanceRef, settlement_ref: { path: paths.settlement, sha256: sha(bytes) },
    status: values.status, ruling, recorded_at: now.toISOString(), issuance_produced_at, issued_at_simulated,
    ...extraRefs,
  }
  const updated = validateResearchMainlineIndex({
    ...index, owner_corrections: [...(index.owner_corrections ?? []), row],
  }, { previous: index })
  const original = index.entries.find(item => item.episode === episode)
  bundle.set(paths.receipt, json({ original, correction: row }))
  const committed = commitBundle({ root, indexFile, before, episode, paths, dir, pending, updated, bundle, values, row })
  return publishedCodeCheck ? { ...committed, published_picks_code_check: publishedCodeCheck } : committed
}

export async function recordMainlineCorrectionAsync(
  argv,
  podcastDir = path.resolve(import.meta.dirname, '..'),
  {
    now: injectedNow = null,
    fetcher = undefined,
    collectScan = collectLockedScan,
    buildDaily = mainlineDailyFromScan,
  } = {},
) {
  const values = parseOptions(argv)
  if (values.status === 'CLOSED_CASH' && !values['from-round']) {
    return recordMainlineCorrection(argv, podcastDir)
  }
  const root = fs.realpathSync(podcastDir)
  const episode = normalizeResearchMainlineEpisode(values.episode)
  const indexFile = path.join(root, INDEX)
  const before = readIndexBytes(indexFile)
  const index = validateResearchMainlineIndex(JSON.parse(before))
  const entry = effectiveMainlineEntries(index).find(item => item.episode === episode)
  if (!entry?.settlement_ref) throw Error('找不到已結算的週次')
  const paths = correctionPaths(index.owner_corrections?.length ?? 0)
  const dir = path.join(root, paths.dir)
  const pending = path.join(dir, 'pending-index.json')
  const rulingDoc = JSON.parse(fs.readFileSync(values['ruling-file'], 'utf8'))
  const { ruling, issuance_produced_at: rawProducedAt, issued_at_simulated } = rulingDoc
  const backfill = parseBackfillRulingConfig({
    root,
    rulingDoc,
    episode,
    status: values.status,
    fromRound: Boolean(values['from-round']),
  })

  // Major 5 / m6: On --resume, strictly verify pending-index minus last row equals current index,
  // then reuse already-staged evidence files without re-fetching official prices.
  if (values.resume) {
    const { pendingIndex, row } = validateResumePendingIndex(pending, index, { episode, status: values.status })
    verifyResumeInputsMatch({ root, row, values, ruling, rawProducedAt, issuedAtSimulated: issued_at_simulated, backfill })
    return commitBundle({ root, indexFile, before, episode, paths, dir, pending, updated: pendingIndex, bundle: new Map(), values, row })
  }

  let issuance
  let issuanceBytes
  let extraFiles = new Map()
  let newerRoundNotice = null
  if (values['from-round']) {
    const built = buildIssuanceFromRound({ root, index, entry, values, paths })
    issuance = built.issuance
    issuanceBytes = built.issuanceBytes
    extraFiles = built.extraFiles
    newerRoundNotice = built.newerRoundNotice
  } else {
    issuanceBytes = fs.readFileSync(values.issuance)
    issuance = JSON.parse(issuanceBytes)
    assertEp86MissingMarkerAuthorized(episode, issuance, backfill)
  }
  const issuance_produced_at = normalizeProducedAt(rawProducedAt, issuance)

  const issuanceSha = sha(issuanceBytes)
  const publishedPicksSha = values['picks-file'] ? sha(fs.readFileSync(values['picks-file'])) : null
  const receivedReviewRef = values['received-review'] ? readReceivedReviewRef(root, values['received-review']) : null
  // Two-layer v4 idempotency + --supersede protection before appending another row.
  const already = checkExistingV4Correction(root, index, {
    episode,
    issuance,
    issuanceSha,
    status: values.status,
    ruling,
    supersede: values.supersede,
    publishedPicksSha,
    receivedReviewRef,
    backfill,
    issuanceProducedAt: issuance_produced_at,
    issuedAtSimulated: issued_at_simulated,
  })
  if (already) return already

  const { calendar } = validateCrossPolicyIfV4(root, index, entry, issuance, backfill, issuanceSha)
  const now = injectedNow instanceof Date ? injectedNow : new Date(injectedNow ?? Date.now())
  if (backfill && now.getTime() < Date.parse(RESEARCH_MAINLINE_MISSING_FIELDS_EARLIEST_RECORDED_AT)) {
    throw Error('EP86 事後補登最早 2027-01-08 14:00 Asia/Taipei 後才准寫入')
  }
  const issuanceRef = { path: paths.issuance, sha256: sha(issuanceBytes) }
  const bundle = new Map([[paths.issuance, issuanceBytes], ...extraFiles])

  let settlement
  if (values.status === 'CLOSED_CASH') {
    if (issuance.calls?.length !== 1 || issuance.calls[0]?.kind !== 'CASH') throw Error('需要一筆 CASH 名單')
    settlement = buildSettlement({ issuance, issuanceRef, now, priceEvidence: null })
    settlement.reason = '依本人改判追加空手結算，實際產出時間見更正紀錄。'
  } else {
    const stockCalls = (issuance.calls ?? []).filter(call => call?.kind === 'STOCK')
    if (stockCalls.length < 1 || stockCalls.length > 2 || issuance.calls.length !== stockCalls.length) {
      throw Error('CLOSED_POSITIONS 需要 1 到 2 筆 STOCK 名單，不得混用 CASH')
    }
    const exitDate = issuance.execution.exit_date ?? researchMainlineWeekFriday(issuance.execution.entry_date)
    requireExitWindow(now, exitDate)
    const revealEpisode = resolveRevealEpisode(root, episode, issuance.execution.entry_date, values['reveal-episode'])
    const lock = deriveCorrectionLock({
      sourceEpisode: episode,
      revealEpisode,
      issuance,
      issuanceRef,
      calendar,
    })
    const lockBytes = json(lock)
    bundle.set(paths.lock, lockBytes)
    const sourceCalls = readMainlineScanCalls(root, lock, { preview: bundle })
    const scan = await collectScan({
      podcastDir: root,
      episodeArg: revealEpisode,
      lock,
      sourceCalls,
      ...(fetcher ? { fetcher } : {}),
      mainline: true,
      now,
    })
    const scanBytes = json(scan)
    bundle.set(paths.scan, scanBytes)
    const daily = buildDaily({ podcastDir: root, episodeArg: revealEpisode, scan })
    daily.lock_sha256 = sha(lockBytes)
    daily.scan_sha256 = sha(scanBytes)
    const dailyBytes = json(daily)
    bundle.set(paths.daily, dailyBytes)

    const dailyRef = { path: paths.daily, sha256: sha(dailyBytes) }
    const resolver = loadResearchMainlinePriceEvidenceResolver({
      podcastDir: root,
      artifactRef: dailyRef,
      preview: bundle,
    })
    const rowsByStockId = new Map((resolver.scan.rows ?? []).map(item => [String(item?.id ?? ''), item]))
    const priceEvidence = {
      episode: revealEpisode,
      artifactRef: dailyRef,
      resolver,
      scanPath: paths.scan,
      scanSha256: resolver.scanSha256,
      rowsByStockId,
    }
    settlement = buildSettlement({ issuance, issuanceRef, now, priceEvidence })
  }
  const settlementBytes = json(settlement)
  bundle.set(paths.settlement, settlementBytes)

  const extraRefs = {}
  let publishedCodeCheck = null
  if (values['picks-file']) {
    const publishedBytes = fs.readFileSync(values['picks-file'])
    publishedCodeCheck = validatePublishedPicksAgainstIssuance(publishedBytes, issuance)
    extraRefs.published_picks_ref = { path: paths.publishedPicks, sha256: sha(publishedBytes) }
    extraRefs.received_review_ref = readReceivedReviewRef(root, values['received-review'])
    extraRefs.published_picks_code_check = publishedCodeCheck
    bundle.set(paths.publishedPicks, publishedBytes)
  }

  const row = {
    episode,
    sequence: entry.sequence,
    replaces_settlement_ref: entry.settlement_ref,
    issuance_ref: issuanceRef,
    settlement_ref: { path: paths.settlement, sha256: sha(settlementBytes) },
    status: values.status,
    ruling,
    recorded_at: now.toISOString(),
    issuance_produced_at,
    issued_at_simulated,
    ...extraRefs,
    ...(backfill ? {
      missing_fields_allowed: backfill.missingFieldsAllowed,
      backfill_kind: backfill.backfillKind,
      ...backfill.evidenceRefs,
    } : {}),
  }
  const updated = validateResearchMainlineIndex({
    ...index,
    owner_corrections: [...(index.owner_corrections ?? []), row],
  }, { previous: index })
  const original = index.entries.find(item => item.episode === episode)
  bundle.set(paths.receipt, json({ original, correction: row }))
  const committed = commitBundle({ root, indexFile, before, episode, paths, dir, pending, updated, bundle, values, row })
  if (!publishedCodeCheck && !newerRoundNotice) return committed
  return {
    ...committed,
    ...(publishedCodeCheck ? { published_picks_code_check: publishedCodeCheck } : {}),
    ...(newerRoundNotice ? { newer_round_notice: newerRoundNotice } : {}),
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    if (process.argv[2] === '--help') console.log(usage)
    else console.log(JSON.stringify(await recordMainlineCorrectionAsync(process.argv.slice(2)), null, 2))
  } catch (error) { console.error('BLOCK:', error.message); process.exitCode = 1 }
}
