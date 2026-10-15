import path from 'node:path'

export function inspectFridaySpokenUnits(contract, episodeDir, readDraft, inspectFridayFixedUnits) {
  const draft = readDraft(episodeDir)
  if (draft === null) return [] // required-file gate 會回報缺 draft.md。
  return inspectFridayFixedUnits({ script: draft, contract, podcastDir: path.dirname(episodeDir) })
    .issues.map((issue) => `draft.md ${issue}`)
}
