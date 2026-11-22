import path from 'node:path'

export function inspectLateStartVisibleAsOf(contract, episodeDir, exists, readFile, usesWednesdayMarketProjection, resolveWednesdayMarketProjection, firstSegmentVisibleText, inspectWednesdayMarketSpeech, firstSegmentUsesAirDateBreadth, speechExcludesMarketDate, inspectAirDateBreadthScope, inspectAirDateRecordingPack, numericDateSpeechForms, speechHasMarketAsOf) {
  if (usesWednesdayMarketProjection(contract)) {
    // 新週三投影獨立於 intake kind／gap／廣度關鍵字；不把 frozen 候選底當公開截止。
    const podcastDir = path.dirname(episodeDir)
    const projection = resolveWednesdayMarketProjection({ contract, podcastDir })
    const speech = firstSegmentVisibleText(contract, episodeDir)
    return inspectWednesdayMarketSpeech({ speech: speech ?? '', projection, podcastDir })
  }
  if (contract.episode < 50) return []
  const intakeFile = path.join(episodeDir, 'editorial-intake.late-start.json')
  if (!exists(intakeFile)) return []
  let intake
  try {
    intake = JSON.parse(readFile(intakeFile, 'utf8'))
  } catch {
    return [] // intake checker 會回報 JSON 錯誤。
  }
  if (!Array.isArray(intake.gap_labels)
    || !intake.gap_labels.some((label) => label?.id === 'air_date_market_session_intentionally_excluded')) {
    return [] // intake checker 會回報 gap 缺失；這裡只驗口播投影。
  }
  const priceAsOf = String(intake.data_cutoff?.price_as_of ?? '').slice(0, 10)
  const airDate = contract.registry.air_date
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(priceAsOf)) return []
  const speech = firstSegmentVisibleText(contract, episodeDir)
  if (speech === null) return [] // heading/file gate 會回報。
  const airDateBreadth = firstSegmentUsesAirDateBreadth(contract, episodeDir)
  const excludesAirDate = speechExcludesMarketDate(speech, airDate, { includeToday: true })
  if (airDateBreadth) {
    const issues = []
    const scope = inspectAirDateBreadthScope(speech, airDate, priceAsOf)
    if (!scope.explicitOptIn) {
      issues.push(`draft.md 第一段使用 air-date 廣度時，必須可見明說 ${airDate} 收盤的廣度`)
    }
    if (!scope.frozenScope) {
      issues.push(`draft.md 第一段使用 air-date 廣度時，必須明說產業／族群籃子仍截至 frozen ${priceAsOf}`)
    }
    if (scope.broadClaim) {
      issues.push(`draft.md 不得把 breadth-only 後補擴張成全部市場資料截至 ${airDate}`)
    }
    issues.push(...inspectAirDateRecordingPack(contract, episodeDir, scope.claimLines))
    if (excludesAirDate) {
      issues.push(`draft.md 第一段不可同時使用 ${airDate} 廣度又宣稱市場資料排除 ${airDate}`)
    }
    return issues
  }
  const issues = []
  const asOfForms = numericDateSpeechForms(priceAsOf)
  const hasMarketAsOf = speechHasMarketAsOf(speech, priceAsOf)
  if (!hasMarketAsOf) {
    issues.push(`draft.md 第一段必須可見口播 frozen market exact as-of ${priceAsOf}（可用 ${asOfForms[1]}）`)
  }
  if (!excludesAirDate) {
    issues.push(`draft.md 第一段必須可見明說市場快照不含 air date ${airDate}（例：不含今天）`)
  }
  return issues
}
