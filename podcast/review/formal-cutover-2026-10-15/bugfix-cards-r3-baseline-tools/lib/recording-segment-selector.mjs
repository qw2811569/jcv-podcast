export function matchSegmentsAtLevel(headings, segments, level) {
  const candidates = headings.filter((heading) => heading.level === level)
  const picked = []
  let cursor = 0
  for (const segment of segments) {
    const index = candidates.findIndex(
      (heading, position) => position >= cursor
        && segment.heading_lint_any_of.some((token) => heading.text.includes(token)),
    )
    if (index === -1) return picked
    picked.push(candidates[index])
    cursor = index + 1
  }
  return picked
}

export function selectSegmentHeadings(headings, segments) {
  const levels = [...new Set(headings.map((heading) => heading.level))].sort((a, b) => a - b)
  let best = []
  for (const level of levels) {
    const picked = matchSegmentsAtLevel(headings, segments, level)
    if (picked.length === segments.length) return picked
    if (picked.length > best.length) best = picked
  }
  return best
}

export function sortedSegments(contract) {
  return [...contract.type.segment_roles].sort((a, b) => a.n - b.n)
}
