export function firstSegmentUsesAirDateBreadth(contract, episodeDir, firstSegmentVisibleText, airDateBreadthMentionLines) {
  const speech = firstSegmentVisibleText(contract, episodeDir)
  return speech !== null
    && airDateBreadthMentionLines(speech, contract.registry.air_date).length > 0
}
