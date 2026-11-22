import { visibleLines, parseDraftHeadings } from './recording-draft-parser.mjs'
import { selectSegmentHeadings, sortedSegments } from './recording-segment-selector.mjs'

export function segmentVisibleText(contract, episodeDir, segmentNumber, readDraft) {
  const draft = readDraft(episodeDir)
  if (draft === null) return null
  const segments = sortedSegments(contract)
  if (segmentNumber < 1 || segments.length < segmentNumber) return null
  const picked = selectSegmentHeadings(parseDraftHeadings(draft), segments)
  if (picked.length < segmentNumber) return null
  const start = picked[segmentNumber - 1].offset
  const end = picked[segmentNumber]?.offset ?? draft.length
  return visibleLines(draft.slice(start, end))
    .map((line) => line.text)
    .join('\n')
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, '$1')
}
