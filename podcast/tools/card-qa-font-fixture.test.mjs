import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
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

const historicalFontInputs = [
  {
    episode: 'ep50',
    htmlSha256: 'bc235df2c9524087c7f5c36a58803968bd8bc644e514dfa6efef02789468c48f',
    remoteResources: '98f620641e26c68caa40f3e38d3f8da27259f049e784bbdabe998223fab311a9',
  },
  {
    episode: 'ep52',
    htmlSha256: 'b8b8d95aad110daa78ff2aba9efd47ed4d8e02851650a8ade09a97045186200e',
    remoteResources: 'a531433bebdaecb540d128a847771717420ad9b2cb884ddc7856643e571d2d67',
  },
]
const historicalFontImport = 'https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700;900&family=Noto+Sans+TC:wght@500;700;900&display=swap'
const emptyRemoteResourcesHash = '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'

for (const input of historicalFontInputs) {
  test(`${input.episode.toUpperCase()} 原始歷史 HTML：封鎖外連後必因 remoteResources 不符而拒絕`, async t => {
    const title = `${input.episode.toUpperCase()}-下週族群風向.html`
    const html = new URL(`../${input.episode}/下週族群風向/${title}`, import.meta.url)
    const config = new URL(`../${input.episode}/card-qa.config.json`, import.meta.url)
    const beforeHtml = fs.readFileSync(html)
    const beforeConfig = fs.readFileSync(config)
    assert.equal(createHash('sha256').update(beforeHtml).digest('hex'), input.htmlSha256)
    const expected = JSON.parse(beforeConfig).scopes.friday_carousel.font_integrity
    assert.equal(expected.remoteResources, input.remoteResources)
    t.after(() => {
      assert.deepEqual(fs.readFileSync(html), beforeHtml, '歷史 HTML 不得被 fixture 改寫')
      assert.deepEqual(fs.readFileSync(config), beforeConfig, '歷史 font integrity 不得重新採樣')
    })

    const browser = await chromium.launch()
    t.after(() => browser.close())
    const page = await browser.newPage()
    const blocked = []
    const externalResponses = []
    page.on('response', response => {
      if (/^https?:/u.test(response.url())) externalResponses.push(response.url())
    })
    await page.route(/^https?:/u, route => {
      blocked.push(route.request().url())
      return route.abort()
    })
    const tracker = await installCardFontResourceTracker(page)
    t.after(() => tracker.dispose())
    await page.goto(html.href, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    const actual = await readCardFontIntegrity(page, tracker)

    assert.ok(blocked.includes(historicalFontImport), '必須實際攔到原 Google Fonts import')
    assert.deepEqual(externalResponses, [], '歷史反例不得取得任何 HTTP(S) response')
    assert.deepEqual(actual.remoteResources, [])
    assert.equal(actual.hashes.remoteResources, emptyRemoteResourcesHash)
    const errors = validateCardFontIntegrity(actual, expected)
    const remoteMismatch = `字型完整性不符：remoteResources expected ${input.remoteResources} actual ${emptyRemoteResourcesHash}`
    assert.ok(errors.includes(remoteMismatch), `必須由原 validator 拒絕 remoteResources：${errors.join('\n')}`)
    t.diagnostic(JSON.stringify({ episode: input.episode, htmlSha256: input.htmlSha256, blocked, externalResponses, remoteMismatch }))
  })
}
