// R061（2026-10-09 本人裁示）：正式族群榜卡一律要有本集定調；資料／presentation 模式只當草稿底。
// 模式只從 gen-sector-card.mjs 寫出的卡片根節點讀：只看真正的開始標籤，全檔只能有一個元素帶
// data-verdict-mode，且它就是集號相符的卡片根節點；註解、script／style 等文字區塊、template、
// 別的屬性值裡拼出的標籤都不算。EP62 起定調由出卡者依已採用 draft.md 寫成圖卡產出；editorial 的
// 定調不綁稿，所以正式卡只認 episode-verdict。
// 不用 npm HTML parser：delivery／tick 經由圖卡 job 載入本檔，錄音路徑的 import 圖不得多依賴套件。

export const SECTOR_VERDICT_FORMAL_SINCE = 61
export const SECTOR_VERDICT_OUTPUT_SINCE = 62

export function formalSectorModes(episode) {
  return episode >= SECTOR_VERDICT_OUTPUT_SINCE ? ['episode-verdict'] : ['episode-verdict', 'editorial']
}

// Elements whose body is text (or inert) for this purpose: a tag spelled inside them is not an element.
const OPAQUE = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'template', 'plaintext'])
const TAG_NAME = /[A-Za-z][^\s/>]*/uy
const ATTR = /[\s/]*([^\s"'>/=][^\s"'>/=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/uy

// Start tags in document order, with attributes (first occurrence wins, as in browsers).
function startTags(html) {
  const tags = []
  let i = 0
  while (i < html.length) {
    const open = html.indexOf('<', i)
    if (open < 0) break
    if (html.startsWith('<!--', open)) { const close = html.indexOf('-->', open + 4); i = close < 0 ? html.length : close + 3; continue }
    TAG_NAME.lastIndex = open + 1
    const name = TAG_NAME.exec(html)?.[0]
    if (!name) { const close = html.indexOf('>', open); i = close < 0 ? html.length : close + 1; continue }
    const attrs = {}
    let cursor = open + 1 + name.length
    for (;;) {
      ATTR.lastIndex = cursor
      const match = ATTR.exec(html)
      if (!match || match[0] === '') break
      const key = match[1].toLowerCase()
      if (!(key in attrs)) attrs[key] = match[2] ?? match[3] ?? match[4] ?? ''
      cursor = ATTR.lastIndex
    }
    const close = html.indexOf('>', cursor)
    i = close < 0 ? html.length : close + 1
    const tag = name.toLowerCase()
    tags.push({ name: tag, attrs })
    if (OPAQUE.has(tag)) {
      const end = html.toLowerCase().indexOf(`</${tag}`, i)
      i = end < 0 ? html.length : end
    }
  }
  return tags
}

export function sectorCardMode(html, episodeLabel) {
  const declared = startTags(String(html)).filter(tag => 'data-verdict-mode' in tag.attrs)
  if (declared.length !== 1) return { mode: null, issue: '卡片根節點的定調模式不是唯一一處' }
  const { attrs } = declared[0]
  const classes = String(attrs.class ?? '').split(/\s+/u).filter(Boolean)
  if (declared[0].name !== 'div' || attrs.id !== 'card' || attrs['data-role'] !== 'sector_board'
    || classes[0] !== 'card' || classes.some(name => !['card', 'editorial'].includes(name))) {
    return { mode: null, issue: '定調模式不在族群榜卡片根節點' }
  }
  if (attrs['data-episode'] !== episodeLabel) return { mode: null, issue: `卡片集號 ${attrs['data-episode']} 不是 ${episodeLabel}` }
  return { mode: attrs['data-verdict-mode'], issue: null }
}
