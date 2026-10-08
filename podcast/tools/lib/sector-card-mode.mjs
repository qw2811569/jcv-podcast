// R061（2026-10-09 本人裁示）：正式族群榜卡一律要有本集定調；資料／presentation 模式只當草稿底。
// 模式只從 gen-sector-card.mjs 原樣寫出的 HTML 讀：每個 `<` 都必須是 renderer 的固定寫法
// （DOCTYPE、白名單標籤、屬性以單一空白分隔且一律雙引號、`>` 收尾；style 內文不含 `<`），
// 任何偏離都不算正式卡，不去猜瀏覽器會怎麼解讀。全檔只能有一個元素帶 data-verdict-mode，
// 且它就是集號相符的卡片根節點。EP62 起定調由出卡者依已採用 draft.md 寫成圖卡產出；editorial
// 的定調不綁稿，所以正式卡只認 episode-verdict。
// 不用 npm HTML parser：delivery／tick 經由圖卡 job 載入本檔，錄音路徑的 import 圖不得多依賴套件。

export const SECTOR_VERDICT_FORMAL_SINCE = 61
export const SECTOR_VERDICT_OUTPUT_SINCE = 62

export function formalSectorModes(episode) {
  return episode >= SECTOR_VERDICT_OUTPUT_SINCE ? ['episode-verdict'] : ['episode-verdict', 'editorial']
}

// The renderer's literal output grammar (EP51+ cards conform; card-renderers-linux.test.mjs checks live output).
const DOCTYPE = /<!DOCTYPE html>/y
const START = /<(html|head|meta|style|body|div|span|b|i)((?: [a-z][a-z0-9-]*(?:="[^"<>]*")?)*)>/y
const END = /<\/(html|head|style|body|div|span|b|i)>/y
const ATTRIBUTE = / ([a-z][a-z0-9-]*)(?:="([^"<>]*)")?/gu

// Start tags in order, or the offset where the file stops being the renderer's own grammar.
function rendererTags(html) {
  const tags = []
  let i = 0
  while ((i = html.indexOf('<', i)) >= 0) {
    let match = null
    for (const token of [DOCTYPE, START, END]) {
      token.lastIndex = i
      match = token.exec(html)
      if (match) break
    }
    if (!match) return { tags, deviation: i }
    i += match[0].length
    if (match[0][1] === '/' || match[0][1] === '!') continue
    const attrs = {}
    for (const [, name, value] of match[2].matchAll(ATTRIBUTE)) {
      if (name in attrs) return { tags, deviation: i - match[0].length }
      attrs[name] = value ?? ''
    }
    tags.push({ name: match[1], attrs })
    if (match[1] === 'style') {
      const close = html.indexOf('</style>', i)
      if (close < 0 || html.slice(i, close).includes('<')) return { tags, deviation: i }
      i = close
    }
  }
  return { tags, deviation: null }
}

export function sectorCardMode(html, episodeLabel) {
  const { tags, deviation } = rendererTags(String(html))
  if (deviation !== null) return { mode: null, issue: `卡片 HTML 第 ${deviation} 字起不是 renderer 原樣寫法` }
  const declared = tags.filter(tag => 'data-verdict-mode' in tag.attrs)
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
