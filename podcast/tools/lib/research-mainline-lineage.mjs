// 研究主線 policy 版本鏈與 v2 交易日曆的唯一讀檔入口。
// active policy 可以換版，但鏈尾必須回到原 v1 BASE bytes；每一集只能用「當時生效」的那一版。
import { sha256 } from './sha256.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import {
  CANONICAL_RESEARCH_MAINLINE_POLICY,
  CORRECTION_DIR, correctionPaths,
  assertNoIssuanceTerminalTiming,
  validateResearchMainlineIssuance,
  validateResearchMainlineSettlement,
  validateResearchMainlineCandidateUniverse,
  RESEARCH_MAINLINE_ISSUANCE_BASENAME,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V2,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V3,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
  RESEARCH_MAINLINE_MISSING_FIELDS_ALLOWED_EPISODE,
  RESEARCH_MAINLINE_POLICY_PATH_PATTERN,
  ResearchMainlineStrategyError,
  normalizeResearchMainlineEpisode,
  parseResearchMainlineTradingCalendar,
  validateMissingFieldsCorrectionRowEligibility,
  validateResearchMainlineAmendmentAuthority,
  validateResearchMainlinePolicy,
} from './research-mainline-strategy.mjs'
import { loadResearchMainlinePriceEvidenceResolver } from './research-mainline-price-evidence.mjs'

const MAX_LINEAGE_DEPTH = 32
const SHA256 = /^[a-f0-9]{64}$/u
export const RESEARCH_MAINLINE_BACKFILL_PIN_REL = 'data/research-mainline-backfill-pin.json'

function taipeiDate(iso) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(iso))
}

export function extractPublishedPickCodes(raw) {
  const text = Buffer.from(raw).toString('utf8').replace(/^\uFEFF/u, '').trim()
  if (!text) return { parseable: false, codes: null }
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const obj = JSON.parse(text)
      const list = Array.isArray(obj) ? obj : (Array.isArray(obj?.calls) ? obj.calls : (Array.isArray(obj?.picks) ? obj.picks : null))
      if (!list || list.length === 0) return { parseable: false, codes: null }
      const codes = []
      for (const item of list) {
        if (item?.kind === 'CASH') continue
        if (item && typeof item === 'object' && (Object.hasOwn(item, 'stock_id') || Object.hasOwn(item, 'code'))) {
          const code = String(item.stock_id ?? item.code ?? '').trim()
          if (/^\d{4,6}[A-Z]?$/u.test(code)) codes.push(code)
          else return { parseable: false, codes: null }
        } else {
          // Unrecognized field/shape must NOT silently become [] ("MATCHED" against CASH).
          return { parseable: false, codes: null }
        }
      }
      return { parseable: true, codes: [...new Set(codes)].sort() }
    } catch {
      return { parseable: false, codes: null }
    }
  }
  const mdCodes = []
  for (const m of text.matchAll(/^[-*]\s*(?:\*\*)?代號(?:\*\*)?\s*[：:]\s*(?:\*\*)?(\d{4,6}[A-Z]?)(?:\*\*)?/gmu)) {
    mdCodes.push(m[1])
  }
  if (mdCodes.length > 0) {
    return { parseable: true, codes: [...new Set(mdCodes)].sort() }
  }
  return { parseable: false, codes: null }
}

export function verifyDeliveryReceiptMatchesIssuance({ receiptRaw, issuance }) {
  let receipt
  try {
    receipt = JSON.parse(Buffer.from(receiptRaw).toString('utf8'))
  } catch (error) {
    fail(`改判補登的 DELIVERY_RECEIPT 不是合法 JSON：${error.message}`)
  }
  if (!receipt || typeof receipt !== 'object') {
    fail('改判補登的 DELIVERY_RECEIPT 必須是 JSON 物件')
  }
  if (receipt.episode !== issuance.episode) {
    fail(`改判補登收據集數 ${receipt.episode ?? '缺'} 與發行檔 ${issuance.episode} 不符`)
  }
  if (receipt.revision !== issuance.selection_provenance.revision) {
    fail(`改判補登收據輪次 ${receipt.revision ?? '缺'} 與發行檔 ${issuance.selection_provenance.revision} 不符`)
  }
  if (receipt.complete !== true) {
    fail(`改判補登收據 complete 必須是 true，實際為 ${receipt.complete}`)
  }
  const receiptAtMs = Date.parse(receipt.at)
  if (!Number.isFinite(receiptAtMs)) {
    fail(`改判補登收據缺有效收到時間 at：${receipt.at ?? '缺'}`)
  }
  if (receiptAtMs !== Date.parse(issuance.selection_provenance.received_at)) {
    fail(`改判補登收據時間 ${receipt.at} 與發行檔 received_at ${issuance.selection_provenance.received_at} 不符`)
  }
  if (receiptAtMs !== Date.parse(issuance.issued_at)) {
    fail(`改判補登收據時間 ${receipt.at} 與發行檔 issued_at ${issuance.issued_at} 不符`)
  }
  const entryOpenMs = Date.parse(`${issuance.execution.entry_date}T09:00:00+08:00`)
  if (receiptAtMs >= entryOpenMs) {
    fail(`改判補登收據時間 ${receipt.at} 必須早於第一個進場日開盤 ${issuance.execution.entry_date}T09:00:00+08:00`)
  }
  return receipt
}

/** @typedef {{ path: string, sha256: string }} ArtifactRef */
/** @typedef {{ received_original_ref: ArtifactRef, broadcast_card_ref: ArtifactRef, published_audio_metadata_ref: ArtifactRef }} BackfillEvidenceRefs */

/**
 * Resolve and read a regular file strictly inside `podcastDir`.
 * @param {string} podcastDir
 * @param {unknown} rel
 * @param {string} label
 * @param {{ requireNormalized?: boolean }} [options]
 * @returns {{ realPath: string, raw: Buffer }}
 */
function resolveContainedFile(podcastDir, rel, label, { requireNormalized = false } = {}) {
  const bad = typeof rel !== 'string' || !rel.trim() || path.isAbsolute(rel) || rel.includes('\\') || rel.split('/').includes('..')
    || (requireNormalized && (rel !== path.posix.normalize(rel) || rel.startsWith('./') || rel.endsWith('/')))
  if (bad) return fail(`${label} 必須是${requireNormalized ? '正規化的 ' : ''}podcast-relative POSIX path`)
  const root = path.resolve(podcastDir)
  const target = path.resolve(root, rel)
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) fail(`${label} 找不到檔案：${rel}`)
  const realRoot = fs.realpathSync(root)
  const realPath = fs.realpathSync(target)
  const physical = path.relative(realRoot, realPath)
  if (physical === '..' || physical.startsWith(`..${path.sep}`) || path.isAbsolute(physical)) fail(`${label} symlink 逃出 podcast root：${rel}`)
  return { realPath, raw: fs.readFileSync(target) }
}

/**
 * Verify one file entry inside a Drive delivery `receipt.json` (unique filename, bytes, SHA-256).
 * @param {{ root: string, roundRel: string, receipt: any, name: string, readFile: (root: string, rel: string) => Buffer | null | undefined }} options
 */
export function verifyDriveReceiptFile({ root, roundRel, receipt, name, readFile }) {
  const matches = (receipt.files ?? []).filter((item) => item?.name === name)
  if (matches.length !== 1) return { ok: false, reason: 'MISSING_OR_DUPLICATE', count: matches.length }
  const row = matches[0]
  const fileRel = `${roundRel}/${name}`
  let raw
  try { raw = readFile(root, fileRel) } catch (error) { return { ok: false, reason: 'READ_ERROR', error } }
  if (!raw || raw.length !== row.bytes || sha256(raw) !== row.sha256) return { ok: false, reason: 'MISMATCH' }
  return { ok: true, raw, ref: { path: fileRel, sha256: row.sha256, bytes: row.bytes } }
}

/** @param {string} podcastDir @param {unknown} relPath @param {string} label @returns {{ ref: ArtifactRef, realPath: string, raw: Buffer }} */
export function readContainedEvidenceRef(podcastDir, relPath, label) {
  const { realPath, raw } = resolveContainedFile(podcastDir, relPath, label, { requireNormalized: true })
  if (raw.length === 0) fail(`事後補登證據檔案是空的：${label} (${String(relPath)})`)
  return { ref: { path: /** @type {string} */ (relPath), sha256: sha256(raw) }, realPath, raw }
}

/** @param {{ podcastDir: string, issuance: any, issuanceSha256: string, evidenceRefs: BackfillEvidenceRefs }} options */
export function verifyBackfillEvidenceMatchesIssuance({ podcastDir, issuance, issuanceSha256, evidenceRefs }) {
  const pinErr = '這不是核過的那一份 EP86 發行檔'
  let pin
  try { pin = JSON.parse(resolveContainedFile(podcastDir, RESEARCH_MAINLINE_BACKFILL_PIN_REL, 'backfill pin', { requireNormalized: true }).raw.toString('utf8')) } catch { fail(pinErr) }
  if (!SHA256.test(String(issuanceSha256 ?? '')) || pin?.episode !== RESEARCH_MAINLINE_MISSING_FIELDS_ALLOWED_EPISODE || !SHA256.test(String(pin?.issuance_sha256 ?? '')) || pin.issuance_sha256 !== issuanceSha256) fail(pinErr)
  /** @type {Array<[string, ArtifactRef | null | undefined]>} */
  const entries = [
    ['received_original_ref', evidenceRefs?.received_original_ref],
    ['broadcast_card_ref', evidenceRefs?.broadcast_card_ref],
    ['published_audio_metadata_ref', evidenceRefs?.published_audio_metadata_ref],
  ]
  /** @type {Set<string>} */
  const seenRealPaths = new Set()
  for (const [label, ref] of entries) {
    if (!ref || typeof ref !== 'object' || typeof ref.path !== 'string' || !SHA256.test(String(ref.sha256 ?? ''))) return fail(`事後補登缺證據引用 ${label}`)
    const loaded = readContainedEvidenceRef(podcastDir, ref.path, label)
    if (seenRealPaths.has(loaded.realPath)) fail(`事後補登證據檔案重複：${label}=${ref.path}`)
    seenRealPaths.add(loaded.realPath)
    if (loaded.ref.sha256 !== ref.sha256) fail(`事後補登證據 SHA 不符：${label} (${ref.path})`)
  }
  const expectedOriginalName = { CANDIDATE_REVIEW: 'candidate-review.md', BROADCAST_SCRIPT: 'broadcast-script.md' }
  const origRef = evidenceRefs.received_original_ref
  const baseName = path.posix.basename(origRef.path)
  const sourceRefs = Array.isArray(issuance?.source_refs) ? issuance.source_refs : []
  const matchingSource = sourceRefs.find((ref) => Object.hasOwn(expectedOriginalName, ref?.role) && ref.path === origRef.path && ref.sha256 === origRef.sha256)
  if (!matchingSource) fail(`received_original_ref 必須與 issuance.source_refs 的 CANDIDATE_REVIEW 或 BROADCAST_SCRIPT 完全一致：${origRef.path}`)
  if (baseName !== expectedOriginalName[matchingSource.role]) fail(`received_original_ref 角色 ${matchingSource.role} 的檔名必須是 ${expectedOriginalName[matchingSource.role]}，實際為 ${baseName}`)
  const receiptRef = sourceRefs.find((ref) => ref?.role === 'DELIVERY_RECEIPT')
  if (!receiptRef) return fail('事後補登缺 DELIVERY_RECEIPT source_ref')
  const roundRel = path.posix.dirname(receiptRef.path)
  if (path.posix.dirname(origRef.path) !== roundRel) fail(`received_original_ref 必須與 DELIVERY_RECEIPT 同目錄：${origRef.path}`)
  const receiptRaw = readContained(podcastDir, receiptRef.path, 'DELIVERY_RECEIPT')
  if (sha256(receiptRaw) !== receiptRef.sha256) fail('事後補登 DELIVERY_RECEIPT SHA 不符')
  let receipt
  try { receipt = JSON.parse(receiptRaw.toString('utf8')) } catch (error) { fail(`事後補登 DELIVERY_RECEIPT 不是合法 JSON：${error.message}`) }
  if (!Array.isArray(receipt?.files)) fail('事後補登 DELIVERY_RECEIPT 缺 files 陣列')
  const checked = verifyDriveReceiptFile({ root: podcastDir, roundRel, receipt, name: baseName, readFile: (dir, rel) => readContained(dir, rel, 'received_original_ref') })
  if (!checked.ok) {
    if (checked.reason === 'MISSING_OR_DUPLICATE') fail(`received_original_ref 在收稿收據 files 中必須恰好有一筆：${baseName}（實際 ${checked.count} 筆）`)
    fail(`received_original_ref 大小或 SHA 與收稿收據 files[${baseName}] 不符`)
  }
}

/** @param {string} message @returns {never} */
function fail(message) {
  throw new ResearchMainlineStrategyError(message)
}

const episodeNo = (value) => Number(normalizeResearchMainlineEpisode(value).slice(2))

function readContained(podcastDir, rel, label) {
  return resolveContainedFile(podcastDir, rel, label).raw
}

function readPinned(podcastDir, ref, label) {
  if (!ref || typeof ref !== 'object' || !SHA256.test(String(ref.sha256 ?? ''))) fail(`${label} 缺 sha256`)
  const raw = readContained(podcastDir, ref.path, `${label}.path`)
  if (sha256(raw) !== ref.sha256) fail(`${label}.sha256 與 current bytes 不一致：${ref.path}`)
  try {
    return { raw, value: JSON.parse(raw.toString('utf8')) }
  } catch (error) {
    fail(`${label} 不是合法 JSON：${error.message}`)
  }
}

// 回傳 newest → root。root 必須是 canonical v1 BASE；AMENDMENT 必須有已驗授權且實際改動欄位與授權相符。
export function loadResearchMainlinePolicyLineage({ podcastDir, activeRef }) {
  if (!activeRef || typeof activeRef !== 'object') fail('active_policy_ref 缺件')
  if (!RESEARCH_MAINLINE_POLICY_PATH_PATTERN.test(String(activeRef.path ?? ''))) {
    fail(`active_policy_ref.path 必須是 data/strategy-evaluation/research-mainline-shadow-policy-v<N>.json：${activeRef.path}`)
  }
  const lineage = []
  const seen = new Set()
  let ref = activeRef
  while (ref) {
    if (lineage.length >= MAX_LINEAGE_DEPTH) fail('research-mainline policy lineage 過深')
    if (seen.has(ref.path)) fail(`research-mainline policy lineage cycle：${ref.path}`)
    seen.add(ref.path)
    if (!RESEARCH_MAINLINE_POLICY_PATH_PATTERN.test(String(ref.path ?? ''))) fail(`policy ref path 不合法：${ref.path}`)
    const loaded = readPinned(podcastDir, ref, `policy ${ref.path}`)
    const policy = validateResearchMainlinePolicy(loaded.value)
    if (policy.policy_version !== ref.version) fail(`policy ${ref.path} version 與 ref 不一致`)
    lineage.push({ ref: { path: ref.path, version: ref.version, sha256: ref.sha256 }, policy, authority: null })
    if (policy.revision.kind === 'BASE') {
      if (ref.path !== CANONICAL_RESEARCH_MAINLINE_POLICY) fail(`lineage root 必須是 ${CANONICAL_RESEARCH_MAINLINE_POLICY}`)
      break
    }
    ref = policy.revision.parent_policy_ref
  }
  if (lineage.at(-1)?.policy.revision.kind !== 'BASE') fail('research-mainline policy lineage 沒有回到 BASE')
  for (let index = 0; index < lineage.length - 1; index += 1) {
    const child = lineage[index].policy
    const parent = lineage[index + 1].policy
    if (
      episodeNo(child.effective_from.episode) <= episodeNo(parent.effective_from.episode)
      || child.effective_from.selection_date <= parent.effective_from.selection_date
    ) fail(`policy ${child.policy_version} effective_from 必須嚴格晚於 parent ${parent.policy_version}`)
    if (child.revision.kind === 'AMENDMENT') {
      const authorityRef = child.revision.authority_ref
      const authority = readPinned(podcastDir, authorityRef, `${child.policy_version} amendment authority`).value
      lineage[index].authority = validateResearchMainlineAmendmentAuthority(authority, { policy: child, parent })
    }
  }
  return lineage
}

// 每一集只能用 selection 當時生效的那一版：最新一版中 effective_from 不晚於該集者。
export function expectedResearchMainlinePolicyEntry(lineage, { episode, selection_date: selectionDate }) {
  const number = episodeNo(episode)
  const entry = lineage.find(({ policy }) => (
    episodeNo(policy.effective_from.episode) <= number
    && policy.effective_from.selection_date <= selectionDate
  ))
  if (!entry) fail(`${episode} ${selectionDate} 早於所有 research-mainline policy 的 effective_from`)
  return entry
}

export function assertResearchMainlinePolicyRefIsEffective(lineage, { episode, selection_date: selectionDate, policyRef, label }) {
  const expected = expectedResearchMainlinePolicyEntry(lineage, { episode, selection_date: selectionDate })
  if (!isDeepStrictEqual(policyRef, expected.ref)) {
    fail(`${label} 必須是 ${episode}（${selectionDate}）當時生效的 ${expected.ref.version}：${expected.ref.path}`)
  }
  return expected
}

// v1 issuance 回 null（週一不靠日曆）；v2/v3/v4 issuance 讀它自己釘住的 CALENDAR bytes。
export function loadResearchMainlineCalendarForIssuance({ podcastDir, issuance }) {
  if (![RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V2, RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V3, RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4].includes(issuance?.contract_version)) return null
  const refs = (Array.isArray(issuance.source_refs) ? issuance.source_refs : []).filter((ref) => ref?.role === 'CALENDAR')
  if (refs.length !== 1) fail('v2 issuance.source_refs 必須精確有 1 筆 CALENDAR')
  if (!SHA256.test(String(refs[0].sha256 ?? ''))) fail('v2 issuance CALENDAR 缺 sha256')
  const raw = readContained(podcastDir, refs[0].path, 'v2 issuance CALENDAR')
  if (sha256(raw) !== refs[0].sha256) fail(`v2 issuance CALENDAR sha256 與 current bytes 不一致：${refs[0].path}`)
  return parseResearchMainlineTradingCalendar(raw)
}

// Independent, create-only receipts let a reader detect even removal of the
// entire optional key. During a preview only the last bundle is in memory.
export function loadMainlineCorrections(podcastDir, index, preview = null) {
  const rows = index.owner_corrections ?? []
  const root = fs.realpathSync(podcastDir)
  const dir = path.join(root, CORRECTION_DIR)
  const count = rows.length - (preview ? 1 : 0)
  if (fs.existsSync(dir)) {
    if (fs.realpathSync(dir) !== dir) fail('owner_corrections 收據目錄不安全')
    const names = fs.readdirSync(dir).filter(name => name !== '.DS_Store').sort()
    for (const [i, name] of names.entries()) {
      const expected = path.basename(correctionPaths(i).dir)
      if (name !== expected || !fs.lstatSync(path.join(dir, name)).isDirectory()) {
        fail('owner_corrections 收據目錄不符：' + name)
      }
    }
    // Only the final rename consumes pending-index.json. An interruption
    // between renames must neither publish a result nor block old readers.
    if (names.length === count + 1 && !preview) {
      const pending = path.join(dir, names.at(-1), 'pending-index.json')
      if (fs.existsSync(pending) && fs.realpathSync(pending) === pending && fs.statSync(pending).isFile()) {
        const proposed = JSON.parse(fs.readFileSync(pending))
        if (proposed.owner_corrections?.length === count + 1
          && isDeepStrictEqual(proposed.owner_corrections.slice(0, count), rows)) names.pop()
      }
    }
    if (names.length !== count) fail('owner_corrections 收據數量不符，檢查刪改或以 --resume 續作')
  } else if (count !== 0) fail('owner_corrections 缺收據')
  if (!rows.length) return []
  const lineage = loadResearchMainlinePolicyLineage({ podcastDir, activeRef: index.active_policy_ref })
  const registry = JSON.parse(readContained(root, 'episode-registry.json', 'registry'))
  return rows.map((row, i) => {
    const paths = correctionPaths(i)
    const original = index.entries.find(entry => entry.episode === row.episode)
    const pending = i === count
    const read = rel => {
      if (pending) return preview.get(rel)
      const file = path.join(root, rel)
      if (!fs.existsSync(file) || fs.realpathSync(file) !== file) fail('owner_corrections 缺原件或 symlink')
      return readContained(root, rel, 'owner_corrections')
    }
    const receipt = JSON.parse(read(paths.receipt))
    if (!isDeepStrictEqual(receipt, { original, correction: row })) fail('owner_corrections 收據與歷史不符')
    const load = ref => {
      const bytes = read(ref.path)
      if (sha256(bytes) !== ref.sha256) fail('owner_corrections SHA 不符：' + ref.path)
      return JSON.parse(bytes)
    }
    const old = readPinned(root, row.replaces_settlement_ref, 'replaces_settlement_ref').value
    const slot = registry.episodes?.[row.episode]
    if (slot?.slot_type !== 'fri' || slot.air_date !== original.selection_date
      || old.episode !== row.episode || old.sequence !== row.sequence || old.cohort_kind !== 'WEEKLY'
      || Date.parse(old.settled_at) >= Date.parse(row.recorded_at)) fail('owner_corrections 原結算身分或時間不符')
    if (isDeepStrictEqual(row.replaces_settlement_ref, original.settlement_ref)) {
      validateResearchMainlineSettlement(old)
      if (original.issuance_ref || old.status !== 'MISSED_ISSUANCE') fail('只支援從 MISSED_ISSUANCE 追加改判')
      assertNoIssuanceTerminalTiming({ episode: row.episode, airDate: slot.air_date,
        selectionDate: original.selection_date, settlement: old })
    }
    const canonical = row.episode + '/' + RESEARCH_MAINLINE_ISSUANCE_BASENAME
    if (fs.existsSync(path.join(root, canonical))) {
      const digest = sha256(readContained(root, canonical, 'canonical issuance'))
      if (!rows.some(item => item.episode === row.episode && item.issuance_ref.sha256 === digest)) {
        fail('更正集另有未登記的 canonical issuance')
      }
    }
    const missingFieldsAllowed = validateMissingFieldsCorrectionRowEligibility(row, 'owner_corrections')
    const issuance = load(row.issuance_ref)
    const effective = assertResearchMainlinePolicyRefIsEffective(lineage, {
      episode: row.episode, selection_date: original.selection_date, policyRef: issuance.policy_ref, label: '更正名單',
    })
    const calendar = loadResearchMainlineCalendarForIssuance({ podcastDir, issuance })
    validateResearchMainlineIssuance(issuance, {
      policy: effective.policy,
      calendar,
      allowCrossPolicyCorrection: true,
      missingFieldsAllowed,
    })
    if (missingFieldsAllowed !== null) {
      verifyBackfillEvidenceMatchesIssuance({
        podcastDir: root,
        issuance,
        issuanceSha256: row.issuance_ref.sha256,
        evidenceRefs: {
          received_original_ref: row.received_original_ref,
          broadcast_card_ref: row.broadcast_card_ref,
          published_audio_metadata_ref: row.published_audio_metadata_ref,
        },
      })
    }
    if (issuance.episode !== row.episode || issuance.sequence !== row.sequence
      || issuance.cohort_kind !== 'WEEKLY' || issuance.selection_date !== original.selection_date
      || (effective.authority && Date.parse(issuance.issued_at) <= Date.parse(effective.authority.recorded_at))) {
      fail('更正名單與原週次或授權時間不符')
    }
    if (issuance.contract_version !== RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4) {
      // m7: Non-v4 corrections keep the strict selection_date lower bound.
      if (taipeiDate(row.issuance_produced_at) < original.selection_date) {
        fail('v1–v3 更正的 issuance_produced_at 不得早於 selection_date')
      }
    } else {
      if (issuance.selection_provenance.issued_at_inferred !== true || row.issued_at_simulated !== true) {
        fail('改判補登的 v4 名單必須標明推定發行時間（issued_at_inferred=true、issued_at_simulated=true）')
      }
      if (Date.parse(issuance.issued_at) >= Date.parse(`${issuance.execution.entry_date}T09:00:00+08:00`)) {
        fail('改判補登的收到時間必須早於第一個進場日 09:00')
      }
      // M4: Verify actual DELIVERY_RECEIPT contents (at, episode, revision, complete) match issuance!
      const receiptRef = issuance.source_refs.find(r => r.role === 'DELIVERY_RECEIPT')
      if (!receiptRef) fail('改判補登的 v4 名單缺 DELIVERY_RECEIPT source_ref')
      const receiptRaw = readContained(root, receiptRef.path, 'DELIVERY_RECEIPT')
      if (sha256(receiptRaw) !== receiptRef.sha256) fail('改判補登 DELIVERY_RECEIPT SHA 不符')
      verifyDeliveryReceiptMatchesIssuance({ receiptRaw, issuance })
      if (row.published_picks_ref) {
        const pubBytes = read(row.published_picks_ref.path)
        if (sha256(pubBytes) !== row.published_picks_ref.sha256) fail('owner_corrections published_picks_ref SHA 不符')
        const recBytes = readContained(root, row.received_review_ref.path, 'received_review_ref')
        if (sha256(recBytes) !== row.received_review_ref.sha256) fail('owner_corrections received_review_ref SHA 不符')
        const pubRefInIssuance = issuance.source_refs.find(r => r.role === 'PUBLISHED_PICKS')
        const recRefInIssuance = issuance.source_refs.find(r => r.role === 'CANDIDATE_REVIEW')
        if (!pubRefInIssuance || pubRefInIssuance.path !== row.published_picks_ref.path || pubRefInIssuance.sha256 !== row.published_picks_ref.sha256) {
          fail('owner_corrections published_picks_ref 未釘入發行檔 source_refs')
        }
        if (!recRefInIssuance || recRefInIssuance.path !== row.received_review_ref.path || recRefInIssuance.sha256 !== row.received_review_ref.sha256) {
          fail('owner_corrections received_review_ref 未釘入發行檔 source_refs')
        }
        const extracted = extractPublishedPickCodes(pubBytes)
        const expectedCheck = extracted.parseable ? 'MATCHED' : 'UNVERIFIED_FREEFORM'
        if (row.published_picks_code_check && row.published_picks_code_check !== expectedCheck) {
          fail(`published_picks_code_check=${row.published_picks_code_check} 與實際解析結果 ${expectedCheck} 不符`)
        }
        if (extracted.parseable) {
          const expectedCodes = issuance.calls.filter(c => c.kind === 'STOCK').map(c => String(c.stock_id)).sort()
          if (!isDeepStrictEqual(extracted.codes, expectedCodes)) {
            fail(`published_picks_ref 代號 ${extracted.codes.join(',') || '空'} 與入帳代號 ${expectedCodes.join(',') || '空'} 不符`)
          }
        }
      }
    }
    if (!row.issued_at_simulated && Date.parse(issuance.issued_at) !== Date.parse(row.issuance_produced_at)) {
      fail('名單 issued_at 並非實際產出時間，須註記 issued_at_simulated')
    }
    for (const ref of issuance.source_refs) {
      const raw = ['PUBLISHED_PICKS', 'VERIFIER_TOOL'].includes(ref.role) && ref.path.startsWith(CORRECTION_DIR + '/')
        ? read(ref.path)
        : readContained(root, ref.path, ref.role)
      if (sha256(raw) !== ref.sha256) fail('更正名單來源 SHA 不符：' + ref.path)
      if (ref.role === 'UNIVERSE') validateResearchMainlineCandidateUniverse(JSON.parse(raw), { issuance })
    }
    const settlement = load(row.settlement_ref)
    if (settlement.status !== row.status || settlement.settled_at !== row.recorded_at
      || !isDeepStrictEqual(settlement.issuance_ref, row.issuance_ref)) {
      fail('owner_corrections 結算與改判不符')
    }
    let priceEvidence = null
    if (row.status === 'CLOSED_CASH') {
      if (settlement.source_refs?.length) fail('owner_corrections CLOSED_CASH 不得含 source_refs')
    } else if (row.status === 'CLOSED_POSITIONS') {
      if (settlement.price_evidence_ref?.path !== paths.daily) {
        fail(`owner_corrections CLOSED_POSITIONS 行情證據必須在 ${paths.daily}`)
      }
      priceEvidence = loadResearchMainlinePriceEvidenceResolver({
        podcastDir: root,
        artifactRef: settlement.price_evidence_ref,
        preview: pending ? preview : null,
      })
      if (settlement.source_refs?.length !== 1 || settlement.source_refs[0].role !== 'MARKET'
        || settlement.source_refs[0].path !== settlement.price_evidence_ref.path
        || settlement.source_refs[0].sha256 !== settlement.price_evidence_ref.sha256) {
        fail('owner_corrections CLOSED_POSITIONS MARKET source_ref 必須 exact 等於 price_evidence_ref')
      }
    }
    validateResearchMainlineSettlement(settlement, {
      issuance,
      calendar,
      priceEvidence,
      allowCrossPolicyCorrection: true,
      missingFieldsAllowed,
    })
    if (Date.parse(row.recorded_at) < Date.parse(settlement.window.exit_date + 'T14:00:00+08:00')) {
      fail('owner_corrections 尚未到結算時間')
    }
    return { row, issuance, settlement, calendar, priceEvidence, missingFieldsAllowed }
  })
}
