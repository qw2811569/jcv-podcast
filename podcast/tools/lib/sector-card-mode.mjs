// R061（2026-10-09 本人裁示）：正式族群榜卡一律要有本集定調；資料／presentation 模式只當草稿底。
// 模式只從 gen-sector-card.mjs 寫出的卡片根節點讀，全檔只能宣告一次，集號要對；
// 註解或旁放節點的同名字串不算。EP62 起定調由出卡者依已採用 draft.md 寫成圖卡產出，
// editorial 的定調不綁稿，所以正式卡只認 episode-verdict。
export const SECTOR_VERDICT_FORMAL_SINCE = 61
export const SECTOR_VERDICT_OUTPUT_SINCE = 62

export function formalSectorModes(episode) {
  return episode >= SECTOR_VERDICT_OUTPUT_SINCE ? ['episode-verdict'] : ['episode-verdict', 'editorial']
}

const CARD_ROOT = /<div class="card(?: editorial)?" id="card" data-role="sector_board" data-verdict-mode="([a-z-]+)" data-episode="(EP\d+)"/gu

export function sectorCardMode(html, episodeLabel) {
  const roots = [...String(html).matchAll(CARD_ROOT)]
  if (roots.length !== 1 || (String(html).match(/data-verdict-mode=/gu) ?? []).length !== 1) {
    return { mode: null, issue: '卡片根節點的定調模式不是唯一一處' }
  }
  if (roots[0][2] !== episodeLabel) return { mode: null, issue: `卡片集號 ${roots[0][2]} 不是 ${episodeLabel}` }
  return { mode: roots[0][1], issue: null }
}
