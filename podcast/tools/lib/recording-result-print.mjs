export function printResult(result, log) {
  const label = `${String(result.episodeArg ?? 'unknown').toUpperCase()}${result.slotType ? ` slot=${result.slotType}` : ''}`
  log(`${result.status} ${label}`)
  for (const issue of result.issues) log(`  BLOCK: ${issue}`)
  for (const warning of result.warnings ?? []) log(`  WARN: ${warning}`)
  for (const reason of result.reviewReasons) log(`  REVIEW: ${reason}`)
  if (result.status === 'READY') {
    log('  錄音 critical path 已齊；圖卡、shorts、錄音後逐字稿與發布簽核不在本 gate。')
  }
}
