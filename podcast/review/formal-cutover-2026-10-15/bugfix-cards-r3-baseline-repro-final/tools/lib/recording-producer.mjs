import path from 'node:path'

export function inspectProducer({ definition, id, episodeArg, episodeDir, episodeNumber, podcastDir }, safeArtifactPath, inspectProducerJson, commandForProducer, runNodeTool) {
  const issues = []
  for (const rel of definition.canonical_files) {
    let file
    try {
      file = safeArtifactPath(episodeDir, rel)
    } catch (error) {
      issues.push(`${id}: ${error.message}`)
      continue
    }
    const problem = inspectProducerJson(file, id, episodeArg, episodeNumber)
    if (problem) issues.push(problem)
  }

  if (issues.length) return issues

  for (const command of commandForProducer(id, { episodeArg, episodeDir, podcastDir })) {
    const result = runNodeTool(command, { podcastDir })
    if (!result.ok) {
      const label = path.basename(command[0])
      issues.push(`${id}: ${label} 未通過（exit ${String(result.exitCode)}）：${result.diagnostic}`)
    }
  }
  return issues
}
