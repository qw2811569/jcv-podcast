import { parseDraftHeadings } from './recording-draft-parser.mjs'
import { selectSegmentHeadings, sortedSegments } from './recording-segment-selector.mjs'

export function inspectDraftSegments(contract, episodeDir, readDraft) {
  const draft = readDraft(episodeDir)
  if (draft === null) return []
  const segments = sortedSegments(contract)
  const headings = parseDraftHeadings(draft)
  const picked = selectSegmentHeadings(headings, segments)
  if (picked.length === segments.length) return []
  const missing = segments[picked.length]
  const tokens = missing.heading_lint_any_of
  const seenInHeading = headings.some((heading) => tokens.some((token) => heading.text.includes(token)))
  const hint = seenInHeading
    ? '（token 有出現在 heading，但不符「同層級且依序」的段落切分；正文裸字不算 heading）'
    : ''
  return [`draft.md 第${missing.n}段缺 canonical heading token：${tokens.join('／')}${hint}`]
}
