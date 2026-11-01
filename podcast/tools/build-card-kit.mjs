// Portable projection of the existing renderers; no selection, settlement or publication.
import fs from 'node:fs'
import coverRules from '../card-kit/card-kit-rules.cjs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { renderWeeklyTaiwanWatchHtml } from './lib/weekly-taiwan-watch-render.mjs'
import { renderFridayCarouselHtml } from './lib/friday-carousel-presentation.mjs'

export function renderCardKit(data) {
  const friday = data.series === '下週族群表態'
  let html
  if (friday) {
    const cover = data.cover
    if (cover?.disclaimer !== coverRules.disclaimer
      || cover.subtitle !== coverRules.subtitle(data.ranking?.length) || !data.ranking?.length) {
      return '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><body style="background:#b00020;color:white;font-size:64px">CARD_KIT_ERROR：缺免責或下週 N 檔；禁止出圖</body></html>'
    }
    html = renderFridayCarouselHtml(data, data.render_options)
      .replace(/<p class="cover-sub">[\s\S]*?<\/p>/u, () => `<p class="cover-sub">${cover.subtitle}</p>`)
  } else html = renderWeeklyTaiwanWatchHtml(data)
  html = html.replace(/file:\/\/\/[^'"\s)]+\/([^/'"\s)]+\.ttf)/gu, (_match, name) => './' + name)
  const json = JSON.stringify(data).replaceAll('<', '\\u003c')
  return html.replace('</head>', '<style>.wm{right:0}</style><style id="card-kit-pending">body{visibility:hidden}</style></head>')
    .replace(/[ \t]+$/gmu, '')
    .replace('</body>', () => `<script id="card-data" type="application/json">${json}</script><script src="./card-kit-rules.cjs"></script><script src="./card-kit-guard.js"></script></body>`)
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { data: { type: 'string' }, out: { type: 'string' } } })
  if (!values.data || !values.out) throw Error('Require --data CARD-DATA.json --out FILE.html (beside card-kit fonts/guard)')
  fs.writeFileSync(values.out, renderCardKit(JSON.parse(fs.readFileSync(values.data))))
}
