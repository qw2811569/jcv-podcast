#!/usr/bin/env node
// 2026-10-07：Podcast 搬到 Linux VM 後，兩支週三卡 renderer 不得依賴 macOS ~/Library/Fonts，
// 族群榜的公開驗證點也不得因字數長而溢出卡面（EP61 78 字 checkpoint）。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test, { after } from 'node:test'

import { chromium } from 'playwright'
import { podcastDir, playwrightLaunchOptions } from './lib/episode-artifacts.mjs'
import { sectorCardMode } from './lib/sector-card-mode.mjs'

const emptyHome = fs.mkdtempSync(path.join(os.tmpdir(), 'card-linux-home-'))
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'card-linux-out-'))
const episode = 910000 + (process.pid % 80000)
const episodeDir = path.join(podcastDir, `ep${episode}`)
fs.mkdirSync(episodeDir)
after(() => {
  for (const dir of [emptyHome, scratch, episodeDir]) fs.rmSync(dir, { recursive: true, force: true })
})

const run = (script, args) => {
  const result = spawnSync(process.execPath, [path.join(import.meta.dirname, script), ...args], {
    cwd: podcastDir, encoding: 'utf8', env: { ...process.env, HOME: emptyHome }, timeout: 240_000,
  })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

function writeSectorEpisode(checkpoint, { board = 'ep59' } = {}) {
  const scan = JSON.parse(fs.readFileSync(path.join(podcastDir, `${board}/sector-board.json`), 'utf8'))
  scan.episode = episode
  fs.writeFileSync(path.join(episodeDir, 'sector-board.json'), `${JSON.stringify(scan)}\n`)
  const brief = JSON.parse(fs.readFileSync(path.join(podcastDir, 'ep51/audience-brief.json'), 'utf8'))
  brief.episode = `EP${episode}`
  brief.carousel_scopes.find((item) => item.scope === '本週族群榜').next_public_checkpoint = checkpoint
  fs.writeFileSync(path.join(episodeDir, 'audience-brief.json'), `${JSON.stringify(brief, null, 2)}\n`)
}

test('族群榜在沒有 macOS 字型資料夾的機器上照樣出圖', () => {
  writeSectorEpisode('2026-09-07(Mon) 收盤核對外資是否續買。')
  const out = path.join(scratch, 'sector-short')
  const result = run('gen-sector-card.mjs', ['--episode', `ep${episode}`, '--out-dir', out])
  assert.equal(result.status, 0, result.output)
  assert.doesNotMatch(fs.readdirSync(out).map((name) => fs.readFileSync(path.join(out, name), 'latin1')).join(''), /Library\/Fonts/u)
  // R061: the formal-card gate reads the mode this renderer actually wrote, from its own HTML.
  const html = fs.readFileSync(path.join(out, fs.readdirSync(out).find((name) => name.endsWith('.html'))), 'utf8')
  assert.equal(sectorCardMode(html, `EP${episode}`).mode, /"verdict_mode": "([a-z-]+)"/u.exec(result.output)?.[1])
})

// EP63（2026-10-14）：榜首 32.95% 時 data-bar-scale-max 被四捨五入成 33.0，renderer 自己的長條比例檢查必紅、
// 整張卡出不來；未使用的 @font-face 也讓瀏覽器永遠不載入那個字型，check-card-qa 判「字型沒載入」。
test('族群榜榜首報酬會被四捨五入時照樣出圖，且宣告的字型全部載入', async () => {
  writeSectorEpisode('2026-09-07(Mon) 收盤核對外資是否續買。')
  const scan = JSON.parse(fs.readFileSync(path.join(episodeDir, 'sector-board.json'), 'utf8'))
  const top = scan.rows.find((row) => row.security.stock_id === scan.board.strong_row_ids[0])
  top.measures.published_return_pct = 20.95
  fs.writeFileSync(path.join(episodeDir, 'sector-board.json'), `${JSON.stringify(scan)}\n`)
  const out = path.join(scratch, 'sector-rounded-max')
  const result = run('gen-sector-card.mjs', ['--episode', `ep${episode}`, '--out-dir', out])
  assert.equal(result.status, 0, result.output)
  assert.match(result.output, /"bar_scale_errors": \[\]/u)
  const html = path.join(out, fs.readdirSync(out).find((name) => name.endsWith('.html')))
  const browser = await chromium.launch(playwrightLaunchOptions(chromium))
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1400 } })
    await page.goto(`file://${html}`)
    await page.evaluate(() => document.fonts.ready)
    const unloaded = await page.evaluate(() => [...document.fonts].filter((face) => face.status !== 'loaded').map((face) => face.family))
    assert.deepEqual(unloaded, [])
  } finally {
    await browser.close()
  }
})

test('族群榜驗證點很長時換行，不溢出卡面', () => {
  writeSectorEpisode('2026-09-07(Mon) 前 CCL 三家九月營收是否守住七、八月平均（台光電約 197 億、台燿約 59 億、聯茂約 49 億），以及投信是否續買。')
  const result = run('gen-sector-card.mjs', ['--episode', `ep${episode}`, '--out-dir', path.join(scratch, 'sector-long')])
  assert.equal(result.status, 0, result.output)
  assert.match(result.output, /"out_of_bounds": \[\]/u)
})

test('每週對帳單在沒有 macOS 字型資料夾的機器上照樣出圖', () => {
  const out = path.join(scratch, 'scorecard')
  const result = run('gen-weekly-scorecard.mjs', ['--episode', 'ep59', '--end', '2026-09-29', '--data-dir', path.join(podcastDir, 'ep59'), '--out-dir', out])
  assert.equal(result.status, 0, result.output)
  assert.ok(fs.readdirSync(out).some((name) => name.endsWith('.jpg')))
})

// Independent oracle: where the text actually lands, not the element box.
async function textOverflow(htmlFile, selector) {
  const browser = await chromium.launch(playwrightLaunchOptions(chromium))
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1400 } })
    await page.goto(`file://${htmlFile}`)
    await page.evaluate(() => document.fonts.ready)
    return await page.evaluate((sel) => {
      const card = document.querySelector('.card').getBoundingClientRect()
      return [...document.querySelectorAll(sel)].some((element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        return [...range.getClientRects()].some((rect) => rect.right > card.right + 0.5 || rect.left < card.left - 0.5)
      })
    }, selector)
  } finally { await browser.close() }
}

const LONG_CHECKPOINT = '2026-09-07(Mon) 前 CCL 三家九月營收是否守住七、八月平均（台光電約 197 億、台燿約 59 億、聯茂約 49 億），以及投信是否續買。'

test('presentation 版面驗證點很長時也換行，實際文字不超出卡面', async () => {
  writeSectorEpisode(LONG_CHECKPOINT, { board: 'ep51' })
  const out = path.join(scratch, 'sector-presentation-long')
  const result = run('gen-sector-card.mjs', ['--episode', `ep${episode}`, '--out-dir', out])
  assert.equal(result.status, 0, result.output)
  const html = path.join(out, fs.readdirSync(out).find((name) => name.endsWith('.html')))
  assert.equal(await textOverflow(html, '.checkpoint'), false)
})

test('文字真的溢出卡面時 renderer 自己要擋，不能只量元素框', () => {
  writeSectorEpisode(`2026-09-07(Mon) ${'ABCDEFGHIJ'.repeat(20)}`, { board: 'ep51' })
  const result = run('gen-sector-card.mjs', ['--episode', `ep${episode}`, '--out-dir', path.join(scratch, 'sector-overflow')])
  assert.notEqual(result.status, 0, result.output)
  assert.match(result.output, /out_of_bounds|callout_out_of_bounds/u)
})
