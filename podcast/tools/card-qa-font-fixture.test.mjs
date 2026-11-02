import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { fixtureFontIntegrity, portableCardHtml } from './fixtures/card-qa-fonts.mjs'
import { installCardFontResourceTracker, readCardFontIntegrity, validateCardFontIntegrity } from './lib/card-font-integrity.mjs'

test('portable QA font fixture：離線 browser 正例無系統 fallback；字型替換與缺檔仍必紅', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-qa-font-fixture-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const external = []
  const htmlPath = path.join(dir, 'card.html')
  let baselineHtml
  const inspect = async html => {
    fs.writeFileSync(htmlPath, html)
    const page = await browser.newPage()
    await page.route(/^https?:/u, route => { external.push(route.request().url()); return route.abort() })
    const tracker = await installCardFontResourceTracker(page)
    try {
      await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)
      if (html === baselineHtml) {
        assert.ok(await page.evaluate(() => [...document.fonts].every(face => face.status === 'loaded')))
      }
      return await readCardFontIntegrity(page, tracker)
    } finally { tracker.dispose(); await page.close() }
  }
  const html = portableCardHtml('<meta charset="utf-8"><style>.copy {font:64px/1.4 sans-serif}</style><section data-role="cover" class="copy">真正留下哪條線？本週四件事①②③④ 6223</section>')
  baselineHtml = html
  const expected = fixtureFontIntegrity('prose')
  const actual = await inspect(html)
  assert.deepEqual(validateCardFontIntegrity(actual, expected), [])
  assert.ok(actual.platformFonts.length > 0)
  assert.ok(actual.platformFonts.every(font => font.isCustomFont))
  assert.deepEqual(external, [])
  // Font mutations happen after fixture preparation; never recapture the baseline.
  const changed = await inspect(html.replace('font:64px/1.4 "Noto Sans TC"', 'font:64px/1.4 Gloock'))
  assert.notEqual(changed.hashes.platformFonts, expected.platformFonts)
  assert.match(validateCardFontIntegrity(changed, expected).join('\n'), /字型完整性不符：platformFonts/u)
  const missing = await inspect(html.replaceAll('NotoSansTC-jcv.woff2', 'missing-font.woff2'))
  assert.match(validateCardFontIntegrity(missing, expected).join('\n'), /字型檔無法讀取/u)
})
