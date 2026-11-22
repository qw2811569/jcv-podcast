import path from 'node:path'
import { WEDNESDAY_FIXED_UNIT_FIRST_EPISODE } from './wednesday-sector-board.mjs'

export function inspectWednesdayFixedUnits(contract, episodeDir, readDraft, inspectWednesdaySpokenUnits, segmentVisibleText) {
  if (contract.slotType !== 'wed' || contract.episode < 51) return []
  if (contract.episode >= WEDNESDAY_FIXED_UNIT_FIRST_EPISODE) {
    const draft = readDraft(episodeDir)
    if (draft === null) return [] // required-file gate 會回報缺 draft.md。
    return inspectWednesdaySpokenUnits({ script: draft, contract, podcastDir: path.dirname(episodeDir) })
      .issues.map((issue) => `draft.md ${issue}`)
  }
  const first = segmentVisibleText(contract, episodeDir, 1)
  const second = segmentVisibleText(contract, episodeDir, 2)
  const issues = []
  if (first !== null && !first.includes('本週族群榜')) {
    issues.push('draft.md 第一段缺週三固定單元「本週族群榜」；產業地圖不得取代族群榜')
  }
  if (second !== null && !second.includes('每週對帳單')) {
    issues.push('draft.md 第二段缺週三固定單元「每週對帳單」；產業地圖必須接在對帳後')
  }
  return issues
}
