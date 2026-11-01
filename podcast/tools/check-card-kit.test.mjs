import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { renderCardKit } from './build-card-kit.mjs'
import { checkCardKit } from './check-card-kit.mjs'
const kit = new URL('../card-kit/', import.meta.url)
const data = JSON.parse(fs.readFileSync(new URL('friday-carousel.card-data.json', kit)))
const previous = JSON.parse(fs.readFileSync(new URL('friday-cover-ep66.json', kit)))
test('existing renderer exports portable HTML and the EP66 fixed cover elements', () => {
  const html = renderCardKit(data)
  assert.equal(checkCardKit({ data, html, previous }).status, 'PASS')
  assert.doesNotMatch(html, /file:\/\/\/|\/home\//u)
  assert.match(html, /src="\.\/card-kit-guard.js"/u)
})
test('both event templates keep the existing card-data schema and renderer', () => {
  for (const name of ['weekly-taiwan-watch', 'weekly-event-review']) {
    const value = JSON.parse(fs.readFileSync(new URL(name + '.card-data.json', kit)))
    assert.equal(checkCardKit({ data: value, html: renderCardKit(value), previous: { episode: 'EP66', series: value.series } }).status, 'PASS')
  }
})
test('browser loads portable fonts, shows a normal cover, and replaces missing embedded fields with red error only', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-kit-browser-'))
  const browser = await chromium.launch({ headless: true })
  try {
    for (const name of fs.readdirSync(kit)) if (/\.(?:ttf|c?js)$/u.test(name)) fs.symlinkSync(fileURLToPath(new URL(name, kit)), path.join(dir, name))
    const page = await browser.newPage({ viewport: { width: 1200, height: 1200 } })
    for (const name of ['friday-carousel', 'weekly-taiwan-watch', 'weekly-event-review']) {
      const file = path.join(dir, name + '.html')
      fs.copyFileSync(new URL(name + '.html', kit), file)
      await page.goto(pathToFileURL(file).href)
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await page.locator('body').evaluate(n => getComputedStyle(n).visibility), 'visible')
      assert.equal(await page.locator('.card').count(), 4)
      assert.equal(await page.locator('.card').evaluateAll(nodes => nodes.every(n => n.scrollHeight <= n.clientHeight && n.scrollWidth <= n.clientWidth)), true)
      for (const family of ['Noto Serif TC', 'Noto Sans TC', 'Gloock', 'PlexMono']) {
        const faces = await page.evaluate(async family => {
          const loaded = await document.fonts.load(`30px "${family}"`)
          return loaded.map(face => ({ family: face.family.replaceAll('"', '').replaceAll("'", ''), status: face.status }))
        }, family)
        assert.ok(faces.length > 0, `${name}: ${family} must have a FontFace`)
        for (const face of faces) {
          assert.equal(face.family, family)
          assert.equal(face.status, 'loaded')
        }
      }
    }
    const invalid = renderCardKit(data).replace(/<script id="card-data"[\s\S]*?<\/script>/u, '<script id="card-data" type="application/json">{"series":"下週族群表態"}</script>')
    const file = path.join(dir, 'missing.html'); fs.writeFileSync(file, invalid)
    await page.goto(pathToFileURL(file).href)
    assert.match(await page.locator('body').textContent(), /CARD_KIT_ERROR/u)
    assert.equal(await page.locator('.card').count(), 0)
    assert.equal(await page.locator('body').evaluate(n => getComputedStyle(n).backgroundColor), 'rgb(176, 0, 32)')
  } finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }) }
})
test('missing cover fields produce red error instead of normal cards', () => {
  for (const key of ['disclaimer', 'subtitle']) {
    const bad = structuredClone(data); delete bad.cover[key]
    const html = renderCardKit(bad)
    assert.match(html, /CARD_KIT_ERROR/u)
    assert.doesNotMatch(html, /data-role="cover"/u)
  }
})
test('regression to missing disclaimer/subtitle, wrong count, or foreign baseline fails', () => {
  const html = renderCardKit(data)
  for (const badHtml of [html.replace('<span>觀念分享 · 非投資建議</span>', '<span></span>'), html.replace(`<p class="cover-sub">${data.cover.subtitle}</p>`, '<p class="cover-sub"></p>')]) {
    assert.throws(() => checkCardKit({ data, html: badHtml, previous }), /COVER_/u)
  }
  const changed = structuredClone(data); changed.ranking.pop()
  assert.throws(() => checkCardKit({ data: changed, html, previous }), /COVER_/u)
  assert.throws(() => checkCardKit({ data, html, previous: { ...previous, series: '別的系列' } }), /PREVIOUS_SERIES/u)
})

test('all exported HTML files exactly match the existing renderer projection', () => {
  for (const name of ['friday-carousel', 'weekly-taiwan-watch', 'weekly-event-review']) {
    const value = JSON.parse(fs.readFileSync(new URL(name + '.card-data.json', kit)))
    assert.equal(fs.readFileSync(new URL(name + '.html', kit), 'utf8'), renderCardKit(value))
  }
})
test('embedded dollar replacement tokens remain literal input data', () => {
  const value = structuredClone(data)
  value.provenance_note = "$& $` $'"
  const html = renderCardKit(value)
  assert.equal(checkCardKit({data: value, html, previous}).status, 'PASS')
})
