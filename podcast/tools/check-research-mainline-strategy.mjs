#!/usr/bin/env node

import {
  existsSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs'
import {
  dirname,
  isAbsolute,
  posix,
  relative,
  resolve,
} from 'node:path'
import { pathToFileURL } from 'node:url'

import {
  assertNoIssuanceTerminalTiming,
  CANONICAL_RESEARCH_MAINLINE_INDEX,
  RESEARCH_MAINLINE_ISSUANCE_BASENAME,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
  ResearchMainlineStrategyError,
  enforceResearchMainlineFourWeekReview,
  effectiveMainlineEntries, mainlineReviewMetrics,
  normalizeResearchMainlineEpisode,
  researchMainlineSha256Bytes,
  researchMainlineWeekFriday,
  validateResearchMainlineIndex,
  validateResearchMainlineCandidateUniverse,
  validateResearchMainlineIssuance,
  validateResearchMainlinePolicy,
  validateResearchMainlineReview,
  validateResearchMainlineSignoff,
  validateResearchMainlineSettlement,
} from './lib/research-mainline-strategy.mjs'
import { loadResearchMainlinePriceEvidenceResolver } from './lib/research-mainline-price-evidence.mjs'
import {
  assertResearchMainlinePolicyRefIsEffective,
  loadResearchMainlineCalendarForIssuance,
  loadResearchMainlinePolicyLineage, loadMainlineCorrections,
} from './lib/research-mainline-lineage.mjs'
import { checkResearchMainlineRawManifest } from './lib/research-mainline-raw-manifest.mjs'
import { spawnSync } from 'node:child_process'
import { hasIndependentMainline } from './lib/friday-release-route.mjs'
import { assertBackfillWindow, independentSourceForReveal, verifyMainlineLock, verifyCashBackfill } from './settle-research-mainline.mjs'
import { confirmedDualMarketClosure } from './lib/market-closure.mjs'

const USAGE = `Usage:
  node podcast/tools/check-research-mainline-strategy.mjs <episode>
  node podcast/tools/check-research-mainline-strategy.mjs --reveal <reveal-episode>
  node podcast/tools/check-research-mainline-strategy.mjs --weekly-reveal <reveal-episode>
  node podcast/tools/check-research-mainline-strategy.mjs --all

Read-only fixed-root gate for the independent research-mainline-shadow-v1
policy, append-only index, episode issuance, settlements, and four-closed-week
reviews. EP52+ Friday slots require an indexed frozen issuance. EP50 remains an
optional pilot: absent is allowed, present must pass the same closed contract.`

function fail(message) {
  throw new ResearchMainlineStrategyError(message)
}

function readJson(path, label) {
  let raw
  try {
    raw = readFileSync(path)
  } catch (error) {
    fail(`${label} 無法讀取：${error.message}`)
  }
  try {
    return {
      raw,
      sha256: researchMainlineSha256Bytes(raw),
      value: JSON.parse(raw.toString('utf8')),
    }
  } catch (error) {
    fail(`${label} 不是合法 JSON：${error.message}`)
  }
}

function readBytes(path, label) {
  try {
    const raw = readFileSync(path)
    return { raw, sha256: researchMainlineSha256Bytes(raw) }
  } catch (error) {
    fail(`${label} 無法讀取：${error.message}`)
  }
}

function containedFile(podcastDir, rel, label) {
  if (typeof rel !== 'string' || !rel.trim() || isAbsolute(rel) || rel.includes('\\')) {
    fail(`${label} 必須是 podcast-relative POSIX file path`)
  }
  const root = resolve(podcastDir)
  const target = resolve(root, rel)
  const lexical = relative(root, target)
  if (lexical === '..' || lexical.startsWith('../') || isAbsolute(lexical)) {
    fail(`${label} 逃出 podcast root：${rel}`)
  }
  if (!existsSync(target)) fail(`${label} 找不到檔案：${rel}`)
  if (!statSync(target).isFile()) fail(`${label} 不是一般檔案：${rel}`)
  let realRoot
  let realTarget
  try {
    realRoot = realpathSync(root)
    realTarget = realpathSync(target)
  } catch (error) {
    fail(`${label} 無法 realpath：${error.message}`)
  }
  const physical = relative(realRoot, realTarget)
  if (physical === '..' || physical.startsWith('../') || isAbsolute(physical)) {
    fail(`${label} symlink 逃出 podcast root：${rel}`)
  }
  return target
}

function verifiedRef(podcastDir, ref, label, { json = true } = {}) {
  const path = containedFile(podcastDir, ref.path, `${label}.path`)
  const loaded = json ? readJson(path, label) : readBytes(path, label)
  if (loaded.sha256 !== ref.sha256) {
    fail(`${label}.sha256 與 current bytes 不一致：${ref.path}`)
  }
  return json ? loaded : { raw: loaded.raw, sha256: loaded.sha256 }
}

function validateSourceRefBytes(podcastDir, sourceRefs, label) {
  for (const [index, ref] of sourceRefs.entries()) {
    verifiedRef(podcastDir, ref, `${label}[${index}]`, { json: false })
  }
}

function loadEpisodeRegistry(podcastDir) {
  const path = resolve(podcastDir, 'episode-registry.json')
  return readJson(path, 'episode-registry.json').value
}

function episodeRegistrySlot(podcastDir, episode) {
  const registry = loadEpisodeRegistry(podcastDir)
  const state = registry?.episodes?.[episode]
  if (!state) return null
  if (!['wed', 'fri'].includes(state.slot_type)) fail(`episode-registry ${episode}.slot_type 不合法`)
  return state.slot_type
}

export { assertNoIssuanceTerminalTiming }

export function checkAllResearchMainlineStrategyState(podcastDir) {
  const registry = loadEpisodeRegistry(podcastDir)
  if (!registry?.episodes || typeof registry.episodes !== 'object' || Array.isArray(registry.episodes)) {
    fail('episode-registry.json 缺 episodes object')
  }
  const pilotPath = resolve(podcastDir, 'ep50', RESEARCH_MAINLINE_ISSUANCE_BASENAME)
  const episodes = Object.entries(registry.episodes)
    .filter(([episode, state]) => {
      const normalized = normalizeResearchMainlineEpisode(episode, 'episode-registry episode key')
      const number = Number(normalized.slice(2))
      if (normalized === 'ep50') return existsSync(pilotPath)
      return number >= 52 && state?.slot_type === 'fri'
    })
    .map(([episode]) => normalizeResearchMainlineEpisode(episode))
    .sort((left, right) => Number(left.slice(2)) - Number(right.slice(2)))

  // Even before EP52 is registered and when the optional pilot is absent, CI
  // must still validate the tracked canonical policy/index rather than no-op.
  const targets = episodes.length ? episodes : ['ep50']
  const results = targets.map((episode) => checkResearchMainlineStrategyState(podcastDir, episode))
  return {
    checked_episodes: episodes,
    required_fridays: results.filter((result) => result.required).length,
    entries: results[0].entries,
    reviews: results[0].reviews,
    ...(results[0].review_comparisons && { review_comparisons: results[0].review_comparisons }),
  }
}

export function checkResearchMainlineStrategyState(podcastDir, episodeInput) {
  const indexPath = resolve(podcastDir, CANONICAL_RESEARCH_MAINLINE_INDEX)
  const indexLoaded = readJson(indexPath, 'canonical research-mainline index')
  return checkProposedMainlineIndex(podcastDir, episodeInput, indexLoaded.value)
}

// The review writer must validate the whole prospective ledger before publishing it.
export function checkProposedMainlineIndex(podcastDir, episodeInput, candidateIndex, preview = null) {
  const episode = normalizeResearchMainlineEpisode(episodeInput)
  const episodeNo = Number(episode.slice(2))
  const index = validateResearchMainlineIndex(candidateIndex)
  // active policy 可換版；鏈尾必須是原 v1 BASE bytes，舊 cohort 永遠讀自己當時的 policy。
  const lineage = loadResearchMainlinePolicyLineage({ podcastDir, activeRef: index.active_policy_ref })
  const policiesByPath = new Map(lineage.map((row) => [row.ref.path, row.policy]))
  const policyHashes = new Map(lineage.map((row) => [row.ref.path, row.ref.sha256]))
  const loadingPolicies = new Set()
  const loadPolicyRef = (ref, label) => {
    if (policiesByPath.has(ref.path)) {
      if (policyHashes.get(ref.path) !== ref.sha256) fail(`${label} 與已載入 policy bytes 矛盾`)
      const existing = policiesByPath.get(ref.path)
      if (existing.policy_version !== ref.version) fail(`${label}.version 與 policy 不一致`)
      return existing
    }
    if (loadingPolicies.has(ref.path)) fail(`${label} policy parent cycle`)
    loadingPolicies.add(ref.path)
    const loaded = verifiedRef(podcastDir, ref, label)
    const candidate = validateResearchMainlinePolicy(loaded.value)
    policiesByPath.set(ref.path, candidate)
    policyHashes.set(ref.path, loaded.sha256)
    if (candidate.policy_version !== ref.version) fail(`${label}.version 與 policy.policy_version 不一致`)
    if (candidate.revision.kind !== 'BASE') {
      const parent = loadPolicyRef(candidate.revision.parent_policy_ref, `${label}.parent_policy_ref`)
      if (
        Number(candidate.effective_from.episode.slice(2)) <= Number(parent.effective_from.episode.slice(2))
        || candidate.effective_from.selection_date <= parent.effective_from.selection_date
      ) fail(`${label} revision effective_from 必須嚴格晚於 parent policy`)
    }
    loadingPolicies.delete(ref.path)
    return candidate
  }

  const issuancesByPath = new Map()
  const settlementsByPath = new Map()
  const priceEvidenceBySettlementPath = new Map()
  const reviewsByPath = new Map()
  const calendarsByIssuancePath = new Map()
  for (const entry of index.entries) {
    let issuance = null
    if (entry.issuance_ref !== null) {
      const expectedPath = `${entry.episode}/${RESEARCH_MAINLINE_ISSUANCE_BASENAME}`
      if (entry.issuance_ref.path !== expectedPath) {
        fail(`index ${entry.episode}.issuance_ref.path 必須是 ${expectedPath}`)
      }
      const loaded = verifiedRef(podcastDir, entry.issuance_ref, `${entry.episode} issuance_ref`)
      const issuancePolicy = loadPolicyRef(loaded.value.policy_ref, `${entry.episode} issuance.policy_ref`)
      const effective = assertResearchMainlinePolicyRefIsEffective(lineage, {
        episode: entry.cohort_kind === 'PILOT' ? lineage.at(-1).policy.effective_from.episode : entry.episode,
        selection_date: entry.cohort_kind === 'PILOT' ? lineage.at(-1).policy.effective_from.selection_date : entry.selection_date,
        policyRef: loaded.value.policy_ref,
        label: `${entry.episode} issuance.policy_ref`,
      })
      const calendar = loadResearchMainlineCalendarForIssuance({ podcastDir, issuance: loaded.value })
      issuance = validateResearchMainlineIssuance(loaded.value, { policy: issuancePolicy, calendar })
      if (effective.authority && Date.parse(issuance.issued_at) <= Date.parse(effective.authority.recorded_at)) {
        fail(`${entry.episode} issuance 早於 ${effective.ref.version} 授權登錄時間；amendment 只能向後生效`)
      }
      calendarsByIssuancePath.set(entry.issuance_ref.path, calendar)
      if (
        issuance.episode !== entry.episode
        || issuance.cohort_kind !== entry.cohort_kind
        || issuance.sequence !== entry.sequence
        || issuance.selection_date !== entry.selection_date
      ) fail(`index entry 與 ${entry.episode} issuance identity 不一致`)
      validateSourceRefBytes(podcastDir, issuance.source_refs, `${entry.episode}.issuance.source_refs`)
      if (issuance.contract_version !== RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4) {
        const universeRef = issuance.source_refs.find((ref) => ref.role === 'UNIVERSE')
        const universeLoaded = verifiedRef(
          podcastDir,
          universeRef,
          `${entry.episode}.issuance.candidate_universe`,
        )
        validateResearchMainlineCandidateUniverse(universeLoaded.value, { issuance })
      }
      issuancesByPath.set(entry.issuance_ref.path, issuance)
    }
    if (entry.settlement_ref !== null) {
      const loaded = verifiedRef(podcastDir, entry.settlement_ref, `${entry.episode} settlement_ref`)
      if (issuance && hasIndependentMainline({ slot_type: 'fri', air_date: entry.selection_date })) {
        const friday = researchMainlineWeekFriday(issuance.execution.entry_date)
        const episodes = loadEpisodeRegistry(podcastDir).episodes
        const reveal = Object.keys(episodes).find(key => episodes[key].slot_type === 'fri'
          && episodes[key].status !== 'cancelled' && episodes[key].air_date === friday)
        if (!reveal) fail(entry.episode + ' 缺主線開獎集')
        try {
          const binding = verifyMainlineLock(podcastDir, reveal, index)
          if (binding.entry.episode !== entry.episode) fail('主線來源不符')
        } catch (error) { fail(error.message) }
        if (loaded.value.status === 'CLOSED_POSITIONS'
          && loaded.value.price_evidence_ref?.path !== reveal + '/research-mainline/reveal-daily.json') {
          fail(entry.episode + ' 主線結算缺獨立行情')
        }
      }
      let priceEvidence = null
      if (loaded.value?.status === 'CLOSED_POSITIONS') {
        try {
          priceEvidence = loadResearchMainlinePriceEvidenceResolver({
            podcastDir,
            artifactRef: loaded.value.price_evidence_ref,
          })
        } catch (error) {
          fail(`${entry.episode} settlement 官方價格證據未通過回讀：${error.message}`)
        }
      }
      const settlement = validateResearchMainlineSettlement(loaded.value, {
        issuance,
        priceEvidence,
        calendar: entry.issuance_ref ? calendarsByIssuancePath.get(entry.issuance_ref.path) ?? null : null,
      })
      if (
        settlement.episode !== entry.episode
        || settlement.cohort_kind !== entry.cohort_kind
        || settlement.sequence !== entry.sequence
      ) fail(`index entry 與 ${entry.episode} settlement identity 不一致`)
      if (issuance === null && settlement.issuance_ref !== null) {
        fail(`${entry.episode} index 無 issuance，但 settlement.issuance_ref 非 null`)
      }
      if (issuance !== null) {
        if (
          settlement.issuance_ref.path !== entry.issuance_ref.path
          || settlement.issuance_ref.sha256 !== entry.issuance_ref.sha256
        ) fail(`${entry.episode} settlement.issuance_ref 與 index 不一致`)
      }
      validateSourceRefBytes(podcastDir, settlement.source_refs, `${entry.episode}.settlement.source_refs`)
      settlementsByPath.set(entry.settlement_ref.path, settlement)
      if (priceEvidence !== null) {
        priceEvidenceBySettlementPath.set(entry.settlement_ref.path, priceEvidence)
      }
    }
  }

  const corrections = loadMainlineCorrections(podcastDir, index, preview)
  /** @type {Map<string, { allowCrossPolicyCorrection: boolean, missingFieldsAllowed: string[] | null }>} */
  const correctionOptionsByIssuancePath = new Map()
  for (const { row, issuance, settlement, calendar, priceEvidence, missingFieldsAllowed } of corrections) {
    issuancesByPath.set(row.issuance_ref.path, issuance)
    calendarsByIssuancePath.set(row.issuance_ref.path, calendar)
    settlementsByPath.set(row.settlement_ref.path, settlement)
    correctionOptionsByIssuancePath.set(row.issuance_ref.path, {
      allowCrossPolicyCorrection: true,
      missingFieldsAllowed: missingFieldsAllowed ?? null,
    })
    if (priceEvidence) priceEvidenceBySettlementPath.set(row.settlement_ref.path, priceEvidence)
  }
  const effectiveEntries = effectiveMainlineEntries(index)
  const comparisons = []
  for (const row of index.reviews) {
    const loaded = verifiedRef(podcastDir, row.review_ref, `review ${row.start_sequence}-${row.end_sequence}`)
    const review = loaded.value
    if (review.decision?.action === 'REVISE') {
      loadPolicyRef(review.decision.next_policy_ref, `review ${row.start_sequence}-${row.end_sequence}.next_policy_ref`)
    }
    validateResearchMainlineReview(review, {
      entries: effectiveMainlineEntries(index, Date.parse(review.reviewed_at)),
      settlementsByPath,
      priceEvidenceBySettlementPath,
      issuancesByPath,
      policiesByPath,
      calendarsByIssuancePath,
      correctionOptionsByIssuancePath,
    })
    if (
      review.range.start_sequence !== row.start_sequence
      || review.range.end_sequence !== row.end_sequence
    ) fail(`index review range ${row.start_sequence}-${row.end_sequence} 與 artifact 不一致`)
    for (const [position, ref] of review.settlement_refs.entries()) {
      verifiedRef(podcastDir, ref, `review ${row.start_sequence}-${row.end_sequence}.settlement_refs[${position}]`)
    }
    loadPolicyRef(review.policy_ref, `review ${row.start_sequence}-${row.end_sequence}.policy_ref`)
    for (const [role, ref] of Object.entries(review.review_evidence_refs)) {
      if (role === 'signoff') {
        const signoff = verifiedRef(
          podcastDir,
          ref,
          `review ${row.start_sequence}-${row.end_sequence}.review_evidence_refs.signoff`,
        ).value
        validateResearchMainlineSignoff(signoff, { review })
        continue
      }
      verifiedRef(podcastDir, ref, `review ${row.start_sequence}-${row.end_sequence}.review_evidence_refs.${role}`, {
        json: false,
      })
    }
    const inRange = entry => entry.sequence >= row.start_sequence && entry.sequence <= row.end_sequence
    if (corrections.some(({ row }) => inRange(row))) {
      const { summary, ...signed } = review.metrics
      comparisons.push({ range: review.range, signed,
        corrected: mainlineReviewMetrics(effectiveEntries.filter(inRange), settlementsByPath) })
    }
    reviewsByPath.set(row.review_ref.path, review)
  }

  const cadence = enforceResearchMainlineFourWeekReview({
    index,
    issuancesByPath,
    settlementsByPath,
    reviewsByPath,
    policiesByPath,
    calendarsByIssuancePath,
    correctionOptionsByIssuancePath,
  })

  const corrected = corrections.some(({ row }) => row.episode === episode)
  const targetEntry = effectiveEntries.find((entry) => entry.episode === episode) ?? null
  const targetIssuanceRel = corrected ? targetEntry.issuance_ref.path : `${episode}/${RESEARCH_MAINLINE_ISSUANCE_BASENAME}`
  const targetIssuanceExists = preview?.has(targetIssuanceRel) || existsSync(resolve(podcastDir, targetIssuanceRel))
  const targetSettlement = targetEntry?.settlement_ref
    ? settlementsByPath.get(targetEntry.settlement_ref.path) ?? null
    : null
  if (targetEntry?.issuance_ref === null && targetSettlement) {
    const record = loadEpisodeRegistry(podcastDir)?.episodes?.[episode]
    assertNoIssuanceTerminalTiming({ episode, airDate: record?.air_date,
      selectionDate: targetEntry.selection_date, settlement: targetSettlement })
  }
  const terminalWithoutIssuance = targetEntry?.issuance_ref === null
    && targetSettlement !== null
    && ['MISSED_ISSUANCE', 'VOID_CALENDAR', 'VOID_SOURCE'].includes(targetSettlement.status)
  const slot = episodeRegistrySlot(podcastDir, episode)
  if (episodeNo >= 52 && slot === null) {
    fail(`EP52+ 必須先在 episode-registry.json 登記 slot_type：${episode}`)
  }
  const required = episodeNo >= 52 && slot === 'fri'
  if (
    required
    && !terminalWithoutIssuance
    && (!targetIssuanceExists || targetEntry?.issuance_ref === null || !targetEntry)
  ) {
    fail(`${episode} 是 EP52+ Friday，缺 frozen research-mainline issuance/index ref`)
  }
  if (targetIssuanceExists) {
    if (!targetEntry?.issuance_ref) fail(`${episode} issuance 已存在但未登記 index`)
    if (targetEntry.issuance_ref.path !== targetIssuanceRel) fail(`${episode} index 未指向 canonical issuance path`)
  } else if (targetEntry?.issuance_ref) {
    fail(`${episode} index 宣稱 issuance，但 canonical file 不存在`)
  }

  return {
    episode,
    required,
    pilot_absent: episode === 'ep50' && !targetIssuanceExists,
    entries: index.entries.length,
    reviews: index.reviews.length,
    active_policy_version: lineage[0].ref.version,
    completed_review_groups: cadence.completed_groups,
    ...(comparisons.length && { review_comparisons: comparisons }),
    target_terminal_status: terminalWithoutIssuance || corrected ? targetSettlement.status : null,
  }
}

// Recording reviews the source issuance. Requiring the current episode's next
// issuance here would invert recording/release dependencies. Release --all stays strict.
export function checkResearchMainlineRevealState(podcastDir, revealInput, { weekly = false } = {}) {
  const reveal = normalizeResearchMainlineEpisode(revealInput)
  if (Number(reveal.slice(2)) < 52) {
    const legacy = checkResearchMainlineStrategyState(podcastDir, reveal)
    return { ...legacy, reveal_episode: reveal, settlement_status: 'LEGACY_NOT_REQUIRED' }
  }
  const registry = loadEpisodeRegistry(podcastDir)
  const current = registry.episodes?.[reveal]
  if (current?.slot_type !== 'fri') fail(`${reveal} reveal 必須為已登記 Friday`)
  if (weekly) {
    let source
    try { source = independentSourceForReveal(registry.episodes, reveal) }
    catch (error) { fail(error.message) }
    if (source) {
      const index = validateResearchMainlineIndex(readJson(resolve(podcastDir, CANONICAL_RESEARCH_MAINLINE_INDEX), 'canonical index').value)
      let binding
      try { binding = verifyMainlineLock(podcastDir, reveal, index) }
      catch (error) { fail(error.message) }
      const checked = checkResearchMainlineStrategyState(podcastDir, source)
      return checkedRevealSettlement(podcastDir, reveal, source, binding.lock?.evaluation_window, checked, index, true)
    }
  }
  const loaded = readJson(containedFile(podcastDir, `${reveal}/definition-lock.json`, 'reveal lock'), 'reveal lock')
  const lock = loaded.value
  if (lock.episode !== reveal.toUpperCase()) fail('reveal lock episode 不一致')
  const source = normalizeResearchMainlineEpisode(lock.scoring_population?.source_episode, 'reveal source')
  if (Number(source.slice(2)) >= Number(reveal.slice(2))) fail('reveal source 必須早於本集')
  if (registry.episodes?.[source]?.slot_type !== 'fri') fail('reveal source 必須為已登記 Friday')
  if (Object.hasOwn(lock, 'backfill') || Object.hasOwn(lock, 'mainline_issuance_ref')) {
    const index = validateResearchMainlineIndex(readJson(resolve(podcastDir, CANONICAL_RESEARCH_MAINLINE_INDEX), 'canonical index').value)
    try {
      verifyCashBackfill(resolve(podcastDir), reveal, index, loaded)
      const settled = effectiveMainlineEntries(index).find(row => row.episode === source)?.settlement_ref
      if (settled) assertBackfillWindow(lock.evaluation_window, settled)
    } catch (error) { fail(error.message) }
    const checked = checkProposedMainlineIndex(podcastDir, source, index)
    const result = checkedRevealSettlement(podcastDir, reveal, source, lock.evaluation_window, checked, index)
    if (result.settlement_status !== 'CLOSED_CASH') fail('backfill requires CLOSED_CASH')
    return result
  }
  const sources = {}
  for (const [field, basename] of [['source_contract_snapshot', 'forecast-contracts.json'], ['source_published_snapshot', 'published-calls.json']]) {
    const ref = lock.scoring_population?.[field]
    if (ref?.path !== `${source}/${basename}` || !/^[a-f0-9]{64}$/.test(ref.sha256 ?? '')) fail(`${field} 未exact釘住source`)
    sources[field] = verifiedRef(podcastDir, ref, field).value
  }
  const parent = sources.source_published_snapshot
  const contracts = sources.source_contract_snapshot
  if (parent.episode !== source.toUpperCase() || contracts.episode !== source.toUpperCase()) fail('source snapshot episode 不一致')
  if (contracts.parent_population !== 'published-calls.json') fail('source parent_population 不一致')
  const expectedWindow = lock.evaluation_window
  for (const snapshot of [parent, contracts]) {
    if (snapshot.window?.start !== expectedWindow?.start || snapshot.window?.end !== expectedWindow?.end) fail('reveal window 與source snapshot 不一致')
  }
  const expectedRevealEnd = confirmedDualMarketClosure(current.air_date)?.last_complete_session
    ?? current.air_date
  if (expectedRevealEnd !== expectedWindow?.end) {
    fail('reveal window.end 與本集最後完整交易日不一致')
  }
  const calls = (parent.calls ?? []).filter((call) => call.scored !== false)
  const codes = calls.map((call) => String(call.code)).sort()
  const declaredCodes = (lock.scoring_population?.codes ?? []).map(String).sort()
  if (!codes.length || new Set(codes).size !== codes.length || JSON.stringify(codes) !== JSON.stringify(declaredCodes)) fail('reveal scored codes 母體不一致')
  const callIds = calls.map((call) => call.call_id).sort()
  if (JSON.stringify(callIds) !== JSON.stringify((contracts.contracts ?? []).map((call) => call.call_id).sort())) fail('reveal source contracts 母體不一致')
  // R075 source contracts carry their own original typed profiles. Validate
  // that normal chain; a missing legacy issuance is not a missing app result.
  if (parent.source === 'owner-ruled-card') {
    try {
      const verifier = containedFile(podcastDir, 'tools/verify-published-calls.mjs', 'R075 verifier')
      const checked = spawnSync(process.execPath, [verifier, source, '--source', 'owner-ruled-card'],
        { cwd: podcastDir, encoding: 'utf8', timeout: 30_000, maxBuffer: 1024 * 1024 })
      if (checked.error || checked.status !== 0) throw Error(checked.error?.message ?? checked.stderr ?? 'R075 verifier failed')
    }
    catch (error) { fail(`R075 source verification failed: ${error.message}`) }
    if (parent.verdict_source !== 'contract' || Object.values(contracts.profile_snapshots ?? {})
      .some(profile => profile.direction === 'research_mainline_settlement' || profile.issuance_ref)) fail('R075 source cannot borrow legacy research authority')
    return { episode: source, reveal_episode: reveal, settlement_status: 'NOT_APPLICABLE_OWNER_TYPED', entries: 0, reviews: 0 }
  }
  // This still checks every indexed issuance/settlement, policy and four-week
  // review. Only the required-issuance target is the source episode.
  const checked = checkResearchMainlineStrategyState(podcastDir, source)
  const index = readJson(resolve(podcastDir, CANONICAL_RESEARCH_MAINLINE_INDEX), 'canonical index').value
  return checkedRevealSettlement(podcastDir, reveal, source, expectedWindow, checked, index,
    hasIndependentMainline(registry.episodes[source]))
}

function checkedRevealSettlement(podcastDir, reveal, source, expectedWindow, checked, index, independent = false) {
  const entry = effectiveMainlineEntries(index).find((row) => row.episode === source)
  const corrected = index.owner_corrections?.some(row => row.episode === source)
  if (!entry && Number(source.slice(2)) < 52) return { ...checked, reveal_episode: reveal, settlement_status: 'LEGACY_NOT_INDEXED' }
  if (!entry?.settlement_ref) fail(`${source} reveal 缺已結算 indexed settlement`)
  if (!corrected && entry.settlement_ref.path !== `${source}/research-mainline-shadow-settlement.json`) fail('reveal settlement path 非canonical')
  const settlement = verifiedRef(podcastDir, entry.settlement_ref, 'reveal settlement').value
  // MISSED_ISSUANCE／VOID_* 的 null window 已由完整策略檢查驗證；不得把沒有
  // 事前發行的週，硬說成有可核對的股票觀察窗。
  if (settlement.window && !(corrected && independent && !expectedWindow)
    && (settlement.window.entry_date !== expectedWindow.start
      || settlement.window.exit_date !== expectedWindow.end)) {
    fail('reveal settlement window 與本次觀察窗不一致')
  }
  if (settlement.status === 'CLOSED_POSITIONS') {
    const dir = independent ? reveal + '/research-mainline' : reveal
    const expectedDaily = corrected
      ? `${posix.dirname(entry.settlement_ref.path)}/reveal-daily.json`
      : dir + '/reveal-daily.json'
    if (settlement.price_evidence_ref?.path !== expectedDaily) fail('reveal settlement price_evidence_ref 不屬本次reveal')
    verifiedRef(podcastDir, settlement.price_evidence_ref, 'reveal current daily')
  }
  // CLOSED_CASH deliberately has no market result. Full checker above validates
  // a genuine CASH issuance, empty results and no fabricated price evidence.
  return { ...checked, reveal_episode: reveal, settlement_status: settlement.status }
}

export function printMainlineComparisons(result, stdout) {
  if (['CLOSED_CASH', 'CLOSED_POSITIONS'].includes(result.target_terminal_status)) {
    stdout.write(`owner_correction=${result.target_terminal_status}\n`)
  }
  for (const row of result.review_comparisons ?? []) {
    stdout.write(`四週 ${row.range.start_sequence}-${row.range.end_sequence} 簽署時=${JSON.stringify(row.signed)} 更正後=${JSON.stringify(row.corrected)}\n`)
  }
}

export function main(argv = process.argv.slice(2), {
  podcastDir = resolve(import.meta.dirname, '..'),
  stdout = process.stdout,
  stderr = process.stderr,
} = {}) {
  if (argv.includes('--help') || argv.includes('-h')) {
    stdout.write(`${USAGE}\n`)
    return 0
  }
  if (argv.length === 1 && argv[0] === '--all') {
    try {
      try { checkResearchMainlineRawManifest(podcastDir) }
      catch (error) { fail(error.message) }
      const result = checkAllResearchMainlineStrategyState(podcastDir)
      stdout.write(
        `PASS research-mainline strategy mode=all `
        + `episodes=${result.checked_episodes.join(',') || 'none'} `
        + `required_fridays=${result.required_fridays} `
        + `entries=${result.entries} reviews=${result.reviews}\n`,
      )
      printMainlineComparisons(result, stdout)
      return 0
    } catch (error) {
      if (error instanceof ResearchMainlineStrategyError) {
        stderr.write(`FAIL: ${error.message}\n`)
        return 1
      }
      throw error
    }
  }
  if (argv.length === 2 && ['--reveal', '--weekly-reveal'].includes(argv[0])) {
    try {
      const result = checkResearchMainlineRevealState(podcastDir, argv[1], { weekly: argv[0] === '--weekly-reveal' })
      stdout.write(`PASS research-mainline reveal=${result.reveal_episode} source=${result.episode} settlement=${result.settlement_status} entries=${result.entries} reviews=${result.reviews}\n`)
      printMainlineComparisons(result, stdout)
      return 0
    } catch (error) {
      if (error instanceof ResearchMainlineStrategyError) {
        stderr.write(`FAIL: ${error.message}\n`)
        return 1
      }
      throw error
    }
  }
  if (argv.length !== 1) {
    stderr.write(`${USAGE}\n`)
    return 1
  }
  try {
    const result = checkResearchMainlineStrategyState(podcastDir, argv[0])
    stdout.write(
      `PASS research-mainline strategy episode=${result.episode} `
      + `required=${result.required} pilot_absent=${result.pilot_absent} `
      + `entries=${result.entries} reviews=${result.reviews}\n`,
    )
    printMainlineComparisons(result, stdout)
    return 0
  } catch (error) {
    if (error instanceof ResearchMainlineStrategyError) {
      stderr.write(`FAIL: ${error.message}\n`)
      return 1
    }
    throw error
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main()
