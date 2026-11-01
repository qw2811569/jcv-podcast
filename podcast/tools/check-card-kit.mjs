// Mechanical fixed-cover comparison. Previous sample must be the same series.
import fs from 'node:fs'
import coverRules from '../card-kit/card-kit-rules.cjs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { parse } from 'parse5'
import Ajv from 'ajv'
const kit = new URL('../card-kit/', import.meta.url)
const ajv = new Ajv({ strict: false })
ajv.addSchema(JSON.parse(fs.readFileSync(new URL('weekly-taiwan-watch.card-data.schema.json', kit))))
const validData = ajv.compile(JSON.parse(fs.readFileSync(new URL('card-data.schema.json', kit))))

function nodes(root, predicate) {
  return [...(predicate(root) ? [root] : []), ...(root.childNodes ?? []).flatMap(node => nodes(node, predicate))]
}
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value
const text = node => node?.nodeName === '#text' ? node.value : (node?.childNodes ?? []).map(text).join('')
const klass = (node, name) => (attr(node, 'class') ?? '').split(/\s/u).includes(name)
export function checkCardKit({ data, html, previous }) {
  if (!validData(data)) throw Error('CARD_DATA_SCHEMA_INVALID')
  if (previous.series !== data.series) throw Error('PREVIOUS_SERIES_MISMATCH')
  const root = parse(html), cover = nodes(root, n => attr(n, 'data-role') === 'cover')[0]
  if (!cover || html.includes('CARD_KIT_ERROR：缺')) throw Error('COVER_MISSING_OR_ERROR')
  if (!nodes(root, n => attr(n, 'src') === './card-kit-rules.cjs').length
    || !nodes(root, n => attr(n, 'src') === './card-kit-guard.js').length
    || !nodes(root, n => attr(n, 'id') === 'card-kit-pending').length) throw Error('CARD_KIT_GUARD_MISSING')
  const texts = nodes(cover, n => n.nodeName === 'span').map(n => text(n).trim())
  if (data.series === '下週族群表態') {
    if (previous.disclaimer !== coverRules.disclaimer || previous.subtitle_pattern !== coverRules.subtitlePattern) throw Error('PREVIOUS_FIXED_ELEMENTS_INVALID')
    const subtitle = text(nodes(cover, n => klass(n, 'cover-sub'))[0]).trim()
    if (data.cover?.disclaimer !== previous.disclaimer || !texts.includes(previous.disclaimer)) throw Error('COVER_DISCLAIMER_MISSING')
    if (subtitle !== data.cover.subtitle || !new RegExp(previous.subtitle_pattern).test(subtitle)
      || subtitle !== coverRules.subtitle(data.ranking?.length)) throw Error('COVER_NEXT_COUNT_MISSING_OR_MISMATCH')
    const embedded = nodes(root, n => attr(n, 'id') === 'card-data')[0]
    if (!embedded || JSON.stringify(JSON.parse(text(embedded))) !== JSON.stringify(data)) throw Error('EMBEDDED_CARD_DATA_MISMATCH')
  }
  for (const match of html.matchAll(/url\(['"]?([^)'"\s]+)['"]?\)/gu)) {
    if (!/^\.\/[A-Za-z0-9_-]+\.ttf$/u.test(match[1])) throw Error('NONPORTABLE_RESOURCE')
  }
  return { status: 'PASS', series: data.series, previous_episode: previous.episode, fixed_elements: data.series === '下週族群表態' ? ['disclaimer', 'subtitle'] : [] }
}
export async function checkVisibleCardKit(htmlPath) {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1200 } })
    await page.goto(pathToFileURL(path.resolve(htmlPath)).href)
    await page.evaluate(() => document.fonts.ready)
    if ((await page.locator('body').textContent()).includes('CARD_KIT_ERROR')
      || await page.locator('body').evaluate(n => getComputedStyle(n).visibility) !== 'visible'
      || !await page.locator('[data-role="cover"]').isVisible()) throw Error('COVER_NOT_VISIBLE')
    if (!await page.locator('.card').evaluateAll(nodes => nodes.length > 0 && nodes.every(n => n.scrollHeight <= n.clientHeight && n.scrollWidth <= n.clientWidth))) throw Error('CARD_OVERFLOW')
  } finally { await browser.close() }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { data: { type: 'string' }, html: { type: 'string' }, previous: { type: 'string' } } })
  try {
    if (!values.data || !values.html || !values.previous) throw Error('Require --data JSON --html HTML --previous SAME-SERIES-FIXED-ELEMENTS.json')
    const result = checkCardKit({ data: JSON.parse(fs.readFileSync(values.data)), html: fs.readFileSync(values.html, 'utf8'), previous: JSON.parse(fs.readFileSync(values.previous)) })
    await checkVisibleCardKit(values.html)
    console.log(JSON.stringify({ ...result, browser_visible_no_overflow: true }))
  } catch (error) { console.error('FAIL: ' + error.message); process.exitCode = 2 }
}
