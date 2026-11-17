import path from 'node:path'
import { inspectRecordingRepetition } from './script-repetition.mjs'

export function checkRecordingReady(episodeArg, podcastDir, imapReader, loadEpisodeContract, inspectIndustryMapRecording, resolveWednesdayMarketProjection, inspectDeliveryEvidence, authoringFilesFor, inspectRequiredFile, inspectDraftSegments, inspectWednesdayFixedUnits, inspectFridaySpokenUnits, inspectLateStartVisibleAsOf, inspectEditorialOrder, inspectEditorialIntakePresence, inspectScriptFocus, inspectForwardValuationClaims, commandsForAuthoring, runNodeTool, RECORDING_PRODUCER_CHECKERS, inspectProducer) {
  const root = path.resolve(podcastDir)
  let contract
  try {
    contract = loadEpisodeContract({ podcastDir: root, episodeArg })
  } catch (error) {
    return {
      status: 'BLOCKED',
      exitCode: 1,
      episodeArg,
      slotType: null,
      issues: [`episode contract：${error.message}`],
      reviewReasons: [],
    }
  }

  const episodeDir = path.join(root, contract.episodeArg)
  const issues = []
  const reviewReasons = []
  const warnings = inspectRecordingRepetition(episodeDir)
  issues.push(...inspectIndustryMapRecording({ podcastDir: root, contract, reader: imapReader }))
  const marketProjection = resolveWednesdayMarketProjection({ contract, podcastDir: root })
  if (!['READY', 'NOT_APPLICABLE'].includes(marketProjection.status)) issues.push(...marketProjection.issues)
  // Legacy manual authoring uses its original chronology checks. The EP55+
  // Code-first consumer has a different, explicit sequence: local Claude Code
  // research and writing, then Codex cross-model review. Adoption mtimes cannot prove it.
  const deliveryEvidence = inspectDeliveryEvidence(root, contract.episodeArg, { marketProjection: resolveWednesdayMarketProjection })
  for (const descriptor of authoringFilesFor(contract)) {
    // 1800 字上限是寫稿前研究 memo 的內容規範。交付 lane 在寫稿後把同版 Claude
    // 審查原文 exact 採用成 research-claude.md（evidence 已驗 exact 與雙簽）；
    // 截短就不是原文，所以只對這份審查原文免上限，下限與其他檔不變。
    const reviewOriginal = descriptor.rel === 'research-claude.md' && deliveryEvidence?.ok === true && deliveryEvidence.review_memo_adopted === true
    const problem = inspectRequiredFile(path.join(episodeDir, descriptor.rel), reviewOriginal ? { ...descriptor, maxChars: 0 } : descriptor)
    if (problem) issues.push(problem)
  }
  issues.push(...inspectDraftSegments(contract, episodeDir))
  issues.push(...inspectWednesdayFixedUnits(contract, episodeDir))
  issues.push(...inspectFridaySpokenUnits(contract, episodeDir))
  issues.push(...inspectLateStartVisibleAsOf(contract, episodeDir))
  if (deliveryEvidence === null && Number(contract.episodeArg.slice(2)) >= 59) {
    issues.push('EP59+ 缺當版 Code 交付與口吻候選雙簽，不得用舊編輯路徑冒充可錄')
  } else if (deliveryEvidence === null) issues.push(...inspectEditorialOrder(contract, episodeDir))
  else if (!deliveryEvidence.ok) issues.push(...deliveryEvidence.issues)
  issues.push(...inspectEditorialIntakePresence(contract, episodeDir))
  issues.push(...inspectScriptFocus({
    episodeDir,
    episodeArg: contract.episodeArg,
  }))
  issues.push(...inspectForwardValuationClaims(contract, episodeDir))

  for (const command of commandsForAuthoring({
    contract,
    episodeDir,
    podcastDir: root,
  })) {
    const result = runNodeTool(command, { podcastDir: root })
    if (!result.ok) {
      issues.push(
        `authoring: ${path.basename(command[0])} 未通過（exit ${String(result.exitCode)}）：${result.diagnostic}`,
      )
    }
  }

  const checkerMapping = RECORDING_PRODUCER_CHECKERS[contract.slotType]
  if (!checkerMapping) {
    issues.push(`未知錄音集型：${contract.slotType}`)
  } else {
    const definitions = contract.type.producer_artifacts.filter((item) => item.lane === 'recording')
    const typeIds = definitions.map((item) => item.id).sort()
    const checkerIds = Object.keys(checkerMapping).sort()
    if (JSON.stringify(typeIds) !== JSON.stringify(checkerIds)) {
      const withoutChecker = typeIds.filter((id) => !checkerIds.includes(id))
      const withoutType = checkerIds.filter((id) => !typeIds.includes(id))
      const details = [
        withoutChecker.length ? `未接 checker：${withoutChecker.join('、')}` : null,
        withoutType.length ? `checker mapping 無對應 recording producer：${withoutType.join('、')}` : null,
      ].filter(Boolean).join('；')
      issues.push(
        `episode-types ${contract.slotType} 的 recording producer ids 必須與 checker mapping exact equality（${details}）`,
      )
    } else {
      for (const definition of definitions) {
        const id = definition.id
        const expectedFiles = checkerMapping[id]
        if (JSON.stringify(definition.canonical_files) !== JSON.stringify(expectedFiles)) {
          issues.push(
            `episode-types ${contract.slotType}.${id}.canonical_files 必須 exact ${JSON.stringify(expectedFiles)}，收到 ${JSON.stringify(definition.canonical_files)}`,
          )
          continue
        }
        const producerIssues = inspectProducer({
          definition,
          id,
          episodeArg: contract.episodeArg,
          episodeDir,
          episodeNumber: contract.episode,
          podcastDir: root,
        })
        issues.push(...producerIssues)
      }
    }
  }

  if (marketProjection.status === 'READY') {
    const finalProjection = resolveWednesdayMarketProjection({ contract, podcastDir: root, boundProjection: marketProjection })
    if (finalProjection.status !== 'READY') issues.push(`R059 recording gate 前後來源漂移或無法驗證：${finalProjection.issues.join('；') || finalProjection.reason || finalProjection.status}`)
  }
  const status = issues.length ? 'BLOCKED' : reviewReasons.length ? 'REVIEW_REQUIRED' : 'READY'
  return {
    status,
    exitCode: status === 'READY' ? 0 : status === 'REVIEW_REQUIRED' ? 3 : 1,
    episodeArg: contract.episodeArg,
    slotType: contract.slotType,
    issues,
    reviewReasons,
    warnings,
    editorial_evidence: deliveryEvidence?.ok ? deliveryEvidence.mode : 'legacy-authoring-order',
  }
}
