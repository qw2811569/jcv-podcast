#!/usr/bin/env node
// 共用 renderer：讀 canonical card-data，產單一 HTML 與 1080x1080 PNG。

import { eventSourcePreviewOmissions } from './lib/card-source-preview.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { chromium } from 'playwright'
import { installCardFontResourceTracker, readCardFontIntegrity } from './lib/card-font-integrity.mjs'
import { WEEKLY_EVENT_FONT_CONTRACT, weeklyEventFontContractErrors } from './lib/weekly-event-font-contract.mjs'

import { episodeContext, parseValueArgs, playwrightLaunchOptions } from './lib/episode-artifacts.mjs'
import {
  buildWeeklyTaiwanWatch,
  CARD_DATA_FILE,
  loadWeeklyTaiwanWatch,
  serializeJson,
  seriesCardFilename,
  seriesHtmlFilename,
  seriesProfileFromName,
  seriesRolesFromCards,
  SERIES_DIR_NAME,
  assertWeeklyTaiwanWatchEpisode,
} from './lib/weekly-taiwan-watch.mjs'
import {
  assertEventCardAccentTypography,
  assertEventReviewDetailTypography,
  renderWeeklyTaiwanWatchHtml,
} from './lib/weekly-taiwan-watch-render.mjs'

const usage = [
  '用法：node tools/render-weekly-taiwan-watch.mjs --episode ep46 --stage review|release',
  '      [--series-dir <dir>] [--out-dir <dir>]',
].join('\n')

let cli
let episode
try {
  cli = parseValueArgs(process.argv.slice(2), ['--episode', '--stage', '--series-dir', '--out-dir', '--source-omissions'])
  if (!cli.episode) throw new Error('缺 --episode')
  if (!['review', 'release'].includes(cli.stage)) throw new Error('--stage 必須 review 或 release')
  episode = episodeContext(cli.episode, { mustExist: !cli['series-dir'] })
} catch (error) {
  console.error(`${error.message}\n${usage}`)
  process.exit(2)
}

const seriesDir = cli['series-dir']
  ? path.resolve(process.cwd(), cli['series-dir'])
  : path.join(episode.dir, SERIES_DIR_NAME)
const outDir = cli['out-dir'] ? path.resolve(process.cwd(), cli['out-dir']) : seriesDir
const cardDataPath = path.join(seriesDir, CARD_DATA_FILE)

try {
  if (cli['source-omissions'] && cli.stage !== 'review') throw Error('source preview 不得 release')
  const input = loadWeeklyTaiwanWatch(seriesDir)
  assertWeeklyTaiwanWatchEpisode(input, episode.label)
  const expected = buildWeeklyTaiwanWatch(input, { requireApproval: cli.stage === 'release' })
  const profile = seriesProfileFromName(expected.series)
  if (!fs.existsSync(cardDataPath)) throw new Error(`缺 ${cardDataPath}，先跑 build-weekly-taiwan-watch.mjs`)
  const actualRaw = fs.readFileSync(cardDataPath, 'utf8')
  let actual
  try { actual = JSON.parse(actualRaw) } catch (error) { throw new Error(`card-data.json 不是合法 JSON：${error.message}`) }
  assert.deepStrictEqual(actual, expected, 'card-data.json 與 feed + calendar + editorial 重算不一致')
  if (actualRaw !== serializeJson(expected)) throw new Error('card-data.json 格式或尾端換行不是 canonical 輸出')

  fs.mkdirSync(outDir, { recursive: true })
  const omissionBytes = cli['source-omissions'] ? fs.readFileSync(cli['source-omissions']) : null
  const sourceOmissions = omissionBytes ? eventSourcePreviewOmissions(expected, Buffer.from(actualRaw), JSON.parse(omissionBytes)) : null
  const html = renderWeeklyTaiwanWatchHtml(expected, { reviewStatus: input.editorial.review.status, sourceOmissions })
  const htmlPath = path.join(outDir, seriesHtmlFilename(episode.label, profile))
  fs.writeFileSync(htmlPath, html)
  const humanizer = spawnSync(process.execPath, [
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-humanizer.mjs'),
    htmlPath,
    '--sync',
  ], { cwd: path.dirname(fileURLToPath(import.meta.url)), encoding: 'utf8' })
  if (humanizer.status !== 0) {
    throw new Error(`humanizer gate 擋下可見文案：${`${humanizer.stdout}${humanizer.stderr}`.trim()}`)
  }
  console.log(`  ${humanizer.stdout.trim().split('\n').at(-1)}`)
  const seriesRoles = seriesRolesFromCards(expected.cards)

  const browser = await chromium.launch(playwrightLaunchOptions(chromium))
  const renderQa = { schema_version: 'weekly-events-render-qa/v1', cards: [] }
  try {
    for (const card of [expected.cover, ...expected.cards]) {
      const page = await browser.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 })
      try {
        const tracker = await installCardFontResourceTracker(page)
        // A real file origin is required for the bundled file:// font URLs.
        // about:blank + setContent silently paints system fallback glyphs.
        await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'networkidle' })
        await page.evaluate(() => document.fonts?.ready)
        const fonts = await page.evaluate(() => Object.fromEntries([...document.fonts].map((face) => [face.family, face.status === 'loaded'])))
        const integrity = await readCardFontIntegrity(page, tracker)
        const fontErrors = weeklyEventFontContractErrors(integrity, fonts)
        if (fontErrors.length) throw new Error(fontErrors.join('；'))
        renderQa.font_contract = { id: WEEKLY_EVENT_FONT_CONTRACT, status: 'PASS', loaded: fonts }
        renderQa.font_integrity = integrity
        await page.addStyleTag({ content: `.card{display:none!important;margin-top:0!important}.card:nth-of-type(${card.index}){display:flex!important}` })
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        const cards = page.locator('.card')
        if (await cards.count() !== seriesRoles.length) {
          throw new Error(`HTML 卡數不是 ${seriesRoles.length}：${await cards.count()}`)
        }
        const locator = cards.nth(card.index - 1)
        const box = await locator.boundingBox()
        if (!box || Math.round(box.width) !== 1080 || Math.round(box.height) !== 1080) {
          throw new Error(`card ${card.index} CSS 尺寸不是 1080x1080`)
        }
        const overflow = await locator.evaluate((element) => {
          const cardRect = element.getBoundingClientRect()
          const selectors = ['.top', '.series-row', '.chapter', '.cover-scope', '.clock', '.measurement-window', '.measurement-window span', 'h1', '.fact', '.watch-box', '.detail-grid', '.detail', '.detail-text', '.known', '.foot']
          return selectors.flatMap((selector) => [...element.querySelectorAll(selector)].flatMap((node) => {
              const rect = node.getBoundingClientRect()
              const outside = rect.left < cardRect.left - 1 || rect.right > cardRect.right + 1 || rect.top < cardRect.top - 1 || rect.bottom > cardRect.bottom + 1
              const internal = node.matches('.detail, .watch-box') &&
                (node.scrollWidth > node.clientWidth + 2 || node.scrollHeight > node.clientHeight + 2)
              return outside || internal
                ? [`${selector}:${Math.round(rect.left - cardRect.left)},${Math.round(rect.top - cardRect.top)},${Math.round(rect.width)}x${Math.round(rect.height)}${internal ? ':scroll-overflow' : ''}`]
                : []
            }))
        })
        if (overflow.length) throw new Error(`card ${card.index} 文字或區塊溢出：${overflow.join('；')}`)
        if (card.role !== 'cover') {
          const accentTypography = await locator.evaluate((element) => {
            const styleOf = (node) => {
              const style = getComputedStyle(node)
              return {
                fontSize: style.fontSize,
                fontWeight: style.fontWeight,
              }
            }
            return {
              watchLabels: [...element.querySelectorAll('.watch-label')].map(styleOf),
              detailLabels: [...element.querySelectorAll('.detail-label')].map(styleOf),
              times: [...element.querySelectorAll('.time')].map(styleOf),
            }
          })
          assertEventCardAccentTypography(accentTypography, card.index)
        }
        if (profile.scopeId === 'weekly_event_review' && card.role !== 'cover') {
          const typography = await locator.evaluate((element) => {
            const styleOf = (node) => {
              const style = getComputedStyle(node)
              return {
                fontSize: style.fontSize,
                lineHeight: style.lineHeight,
                fontWeight: style.fontWeight,
              }
            }
            return {
              texts: [...element.querySelectorAll('.detail-text')].map(styleOf),
              labels: [...element.querySelectorAll('.detail-label')].map(styleOf),
            }
          })
          assertEventReviewDetailTypography(typography, card.index)
        }
        const out = path.join(outDir, seriesCardFilename(episode.label, card.index, card.role, profile))
        await locator.screenshot({ path: out, animations: 'disabled' })
        // Scale the same painted surface; no alternate mobile typography or data.
        await locator.evaluate((element) => { element.style.transformOrigin = 'top left'; element.style.transform = 'scale(0.2222222222222222)' })
        const thumbnailDir = path.join(outDir, '240')
        fs.mkdirSync(thumbnailDir, { recursive: true })
        const thumbnail = path.join(thumbnailDir, path.basename(out))
        await locator.screenshot({ path: thumbnail, animations: 'disabled' })
        renderQa.cards.push({ role: card.role, file: path.basename(out), size: [1080, 1080], thumbnail: path.relative(outDir, thumbnail), thumbnail_size: [240, 240] })
        const label = card.role === 'cover' ? `${card.date_range}｜${card.headline}` : `${card.date_label}｜${card.title}`
        console.log(`  ${card.index}/${seriesRoles.length} ${label}｜${path.basename(out)}`)
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
  fs.writeFileSync(path.join(outDir, 'render-qa.json'), serializeJson(renderQa))
  console.log(`RENDERED: ${path.relative(process.cwd(), htmlPath)}（stage=${cli.stage}）`)
} catch (error) {
  console.error(`RENDER FAIL: ${error.message}`)
  process.exit(1)
}
