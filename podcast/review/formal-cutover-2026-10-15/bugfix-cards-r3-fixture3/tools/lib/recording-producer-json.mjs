import path from 'node:path'

export function inspectProducerJson(file, id, episodeArg, episodeNumber, inspectRequiredFile, readFile) {
  const rel = path.basename(file)
  const baseProblem = inspectRequiredFile(file, { rel, kind: 'json' })
  if (baseProblem) return `${id}: ${baseProblem}`
  const value = JSON.parse(readFile(file, 'utf8'))
  if (['revealDaily', 'verdicts'].includes(id) && value.episode !== episodeArg) {
    return `${id}: ${rel}.episode=${String(value.episode)}，應為 ${episodeArg}`
  }
  return null
}
