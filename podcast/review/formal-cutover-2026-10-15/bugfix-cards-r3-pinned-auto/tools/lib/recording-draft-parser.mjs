export function visibleLines(source) {
  const lines = []
  let offset = 0
  let fence = null
  let comment = false
  for (const rawLine of source.split('\n')) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
    let text = line
    if (comment) {
      const end = text.indexOf('-->')
      if (end === -1) text = ''
      else {
        text = text.slice(end + 3)
        comment = false
      }
    }
    text = text.replace(/<!--[\s\S]*?-->/gu, '')
    const open = text.indexOf('<!--')
    if (open !== -1) {
      text = text.slice(0, open)
      comment = true
    }
    const marker = text.match(/^\s*(`{3,}|~{3,})/u)?.[1] ?? null
    if (fence === null && marker) {
      fence = { character: marker[0], length: marker.length }
    } else if (fence !== null) {
      const closing = text.match(/^\s*(`{3,}|~{3,})\s*$/u)?.[1] ?? null
      if (
        closing
        && closing[0] === fence.character
        && closing.length >= fence.length
      ) fence = null
    } else {
      lines.push({ text, offset })
    }
    offset += rawLine.length + 1
  }
  return lines
}

export function parseDraftHeadings(source) {
  const headings = []
  for (const line of visibleLines(source)) {
    const match = line.text.match(/^(#{1,6})\s+(.*\S)\s*$/u)
    if (match) headings.push({ level: match[1].length, text: match[2], offset: line.offset })
  }
  return headings
}
