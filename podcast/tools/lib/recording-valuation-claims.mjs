import path from 'node:path'
import { FORWARD_VALUATION_SINCE_EPISODE, inspectForwardValuation } from './forward-valuation-contract.mjs'

export function inspectForwardValuationClaims(contract, episodeDir, readFile) {
  if (contract.episode < FORWARD_VALUATION_SINCE_EPISODE) return []
  let draft
  let brief
  try {
    draft = readFile(path.join(episodeDir, 'draft.md'), 'utf8')
    brief = JSON.parse(readFile(path.join(episodeDir, 'audience-brief.json'), 'utf8'))
  } catch {
    return []
  }
  return inspectForwardValuation({
    valuation: brief?.conditional_topics?.valuation,
    texts: [draft],
    label: 'draft.md',
  }).map((error) => `forward valuation：${error}`)
}
