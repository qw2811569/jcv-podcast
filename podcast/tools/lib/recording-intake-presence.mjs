import path from 'node:path'

export function inspectEditorialIntakePresence(contract, episodeDir, exists) {
  if (contract.episode < 50) return []
  const preclose = exists(path.join(episodeDir, 'editorial-intake.preclose.json'))
  const lateStart = exists(path.join(episodeDir, 'editorial-intake.late-start.json'))
  if (preclose || lateStart) return []
  return ['缺 editorial intake 候選底：需 editorial-intake.preclose.json 或 editorial-intake.late-start.json']
}
