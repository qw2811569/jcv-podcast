import fs from 'node:fs'
import path from 'node:path'

const parseAttributes = (source, label) => {
  const attributes = new Map()
  let offset = 0
  while (offset < source.length) {
    while (/\s/.test(source[offset] ?? '')) offset += 1
    if (offset >= source.length) break
    const nameMatch = source.slice(offset).match(/^[A-Za-z_:][A-Za-z0-9_.:-]*/)
    if (!nameMatch) throw new Error(`${label}: malformed SVG attribute near ${JSON.stringify(source.slice(offset, offset + 24))}`)
    const name = nameMatch[0].toLowerCase()
    offset += nameMatch[0].length
    while (/\s/.test(source[offset] ?? '')) offset += 1
    let value = ''
    if (source[offset] === '=') {
      offset += 1
      while (/\s/.test(source[offset] ?? '')) offset += 1
      const quote = source[offset]
      if (quote !== '"' && quote !== "'") throw new Error(`${label}: SVG attribute ${name} must use quotes`)
      offset += 1
      const end = source.indexOf(quote, offset)
      if (end < 0) throw new Error(`${label}: unterminated SVG attribute ${name}`)
      value = source.slice(offset, end)
      offset = end + 1
    }
    if (attributes.has(name)) throw new Error(`${label}: duplicate SVG attribute ${name}`)
    attributes.set(name, value)
  }
  return attributes
}

const stringAttribute = (attributes, name) => attributes.get(name.toLowerCase()) ?? null

const numericAttribute = (attributes, name, label) => {
  const value = stringAttribute(attributes, name)
  if (value === null) throw new Error(`${label}: missing numeric ${name}`)
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(value)) throw new Error(`${label}: invalid numeric ${name}=${JSON.stringify(value)}`)
  return Number(value)
}

const optionalNumericAttribute = (attributes, name, fallback, label) => {
  if (stringAttribute(attributes, name) === null) return fallback
  return numericAttribute(attributes, name, label)
}

const hiddenByAttributes = (attributes, label) => {
  const display = stringAttribute(attributes, 'display')?.trim().toLowerCase()
  const visibility = stringAttribute(attributes, 'visibility')?.trim().toLowerCase()
  const opacity = optionalNumericAttribute(attributes, 'opacity', 1, label)
  return attributes.has('hidden') || display === 'none' || visibility === 'hidden' || visibility === 'collapse' || opacity <= 0
}

const presentationFor = (attributes, inherited, label) => ({
  fill: (stringAttribute(attributes, 'fill') ?? inherited?.fill ?? '#000000').trim().toLowerCase(),
  stroke: (stringAttribute(attributes, 'stroke') ?? inherited?.stroke ?? 'none').trim().toLowerCase(),
  fillOpacity: optionalNumericAttribute(attributes, 'fill-opacity', inherited?.fillOpacity ?? 1, label),
  strokeOpacity: optionalNumericAttribute(attributes, 'stroke-opacity', inherited?.strokeOpacity ?? 1, label),
  strokeWidth: optionalNumericAttribute(attributes, 'stroke-width', inherited?.strokeWidth ?? 1, label),
})

const invisibleAnchor = (presentation) => {
  const fillVisible = presentation.fill !== 'none' && presentation.fill !== 'transparent' && presentation.fillOpacity > 0
  const strokeVisible = presentation.stroke !== 'none' && presentation.stroke !== 'transparent'
    && presentation.strokeOpacity > 0 && presentation.strokeWidth > 0
  return !fillVisible && !strokeVisible
}

export function conceptAnchorsForSvg(svgSource, label = 'SVG') {
  const source = svgSource.replace(/<!--[\s\S]*?-->/g, '')
  if (/<style\b/i.test(source)) throw new Error(`${label}: style elements are forbidden in deterministic concept geometry`)
  const anchors = new Map()
  const stack = []
  const forbiddenContainers = new Set(['defs', 'clippath', 'mask', 'symbol'])
  const allowedAnchors = new Set(['rect', 'circle', 'ellipse'])
  const elements = source.matchAll(/<(\/?)\s*([A-Za-z_][A-Za-z0-9_.:-]*)([^<>]*?)(\/?)>/g)
  for (const match of elements) {
    const [, closing, qualifiedTag, rawAttributes, selfClosing] = match
    const tag = qualifiedTag.toLowerCase().split(':').at(-1)
    if (closing) {
      const current = stack.pop()
      if (!current || current.tag !== tag) throw new Error(`${label}: malformed SVG nesting at </${qualifiedTag}>`)
      continue
    }

    const attributes = parseAttributes(rawAttributes, `${label}.<${qualifiedTag}>`)
    if (attributes.has('transform')) throw new Error(`${label}: transform attributes are forbidden in deterministic concept geometry`)
    if (attributes.has('style')) throw new Error(`${label}: inline style attributes are forbidden in deterministic concept geometry`)

    const inheritedForbidden = stack.some((entry) => entry.forbidden)
    const inheritedHidden = stack.some((entry) => entry.hidden)
    const forbidden = inheritedForbidden || forbiddenContainers.has(tag)
    const hidden = inheritedHidden || hiddenByAttributes(attributes, `${label}.<${qualifiedTag}>`)
    const presentation = presentationFor(attributes, stack.at(-1)?.presentation, `${label}.<${qualifiedTag}>`)
    const id = stringAttribute(attributes, 'data-concept')
    if (id) {
      if (forbidden) throw new Error(`${label}.${id}: data-concept cannot be inside defs, clipPath, mask, or symbol`)
      if (!allowedAnchors.has(tag)) throw new Error(`${label}.${id}: data-concept anchor must be rect, circle, or ellipse`)
      if (hidden) throw new Error(`${label}.${id}: concept anchor cannot be hidden or opacity 0`)
      if (invisibleAnchor(presentation)) throw new Error(`${label}.${id}: concept anchor must have a visible fill or stroke`)
      if (anchors.has(id)) throw new Error(`${label}: duplicate data-concept ${id}`)

      let x
      let y
      let width
      let height
      if (tag === 'rect') {
        x = numericAttribute(attributes, 'x', `${label}.${id}`)
        y = numericAttribute(attributes, 'y', `${label}.${id}`)
        width = numericAttribute(attributes, 'width', `${label}.${id}`)
        height = numericAttribute(attributes, 'height', `${label}.${id}`)
      } else {
        const cx = numericAttribute(attributes, 'cx', `${label}.${id}`)
        const cy = numericAttribute(attributes, 'cy', `${label}.${id}`)
        const rx = numericAttribute(attributes, tag === 'circle' ? 'r' : 'rx', `${label}.${id}`)
        const ry = tag === 'circle' ? rx : numericAttribute(attributes, 'ry', `${label}.${id}`)
        x = cx - rx
        y = cy - ry
        width = rx * 2
        height = ry * 2
      }
      if (![x, y, width, height].every(Number.isFinite)) throw new Error(`${label}.${id}: invalid concept geometry`)
      if (width <= 0 || height <= 0) throw new Error(`${label}.${id}: concept geometry must have positive dimensions`)
      anchors.set(id, {
        id,
        x,
        y,
        width,
        height,
        hotspot: {
          x: Number(((x + width / 2) / 8).toFixed(2)),
          y: Number(((y + height / 2) / 8).toFixed(2)),
        },
      })
    }

    if (!selfClosing) stack.push({ tag, forbidden, hidden, presentation })
  }
  if (stack.length) throw new Error(`${label}: malformed SVG nesting; unclosed <${stack.at(-1).tag}>`)
  return anchors
}

export function deriveChainHotspots(root, chain) {
  const assetPath = path.join(root, chain.visual.asset)
  const svgSource = fs.readFileSync(assetPath, 'utf8')
  const anchors = conceptAnchorsForSvg(svgSource, chain.id)
  const layerIds = new Set(chain.visual.layers.map((layer) => layer.id))
  for (const id of anchors.keys()) {
    if (!layerIds.has(id)) throw new Error(`${chain.id}: SVG data-concept ${id} has no matching visual layer`)
  }
  return chain.visual.layers.map((layer) => {
    const anchor = anchors.get(layer.id)
    if (!anchor) throw new Error(`${chain.id}: visual layer ${layer.id} has no SVG data-concept anchor`)
    if (Math.min(anchor.width, anchor.height) < 60) {
      throw new Error(`${chain.id}.${layer.id}: concept anchor minimum side ${Math.min(anchor.width, anchor.height)} is below 60 viewBox units`)
    }
    return { ...layer, hotspot: anchor.hotspot }
  })
}

export function withDerivedHotspots(root, chain) {
  return {
    ...chain,
    visual: {
      ...chain.visual,
      layers: deriveChainHotspots(root, chain),
    },
  }
}
