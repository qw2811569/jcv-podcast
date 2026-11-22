import path from 'node:path'

export function commandForProducer(id, { episodeArg, episodeDir, podcastDir }) {
  const tool = (name) => path.join(podcastDir, 'tools', name)
  switch (id) {
    case 'revealScan':
      return [[tool('collect-reveal-scan.mjs'), episodeArg, '--check']]
    case 'revealDaily':
      return [[tool('check-reveal-daily.mjs'), episodeArg]]
    case 'verdicts':
      return [
        [tool('compute-verdicts.mjs'), episodeArg, '--verify'],
        [tool('check-scoring-population.mjs'), `${episodeArg}/scoring-population.json`],
      ]
    default:
      throw new Error(`沒有錄音 producer checker：${id}`)
  }
}
