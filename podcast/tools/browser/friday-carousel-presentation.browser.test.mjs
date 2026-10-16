import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { renderFridayCarouselHtml } from '../lib/friday-carousel-presentation.mjs'
import { HYBRID_QUADRANT_SELECTION_CONTRACT } from '../lib/hybrid-quadrant-selection.mjs'

// 合成資料，只驗瀏覽器的最終公開文字、字重、對比及 LOCK 版面，不宣稱行情驗證。
const ranking = [2, 3, 3, 4, 4].map((quadrant, i) => ({ code: String(9920 + i), name: `合成${'甲乙丙丁戊'[i]}-KY`, quadrant,
  status: quadrant === 2 ? '新訊號' : quadrant === 3 ? '流出要避' : '看戲別當佈局', market: '上市', industry: '合成產業',
  foreign_lots: 100, trust_lots: -100, adjusted_return_pct: i === 0 ? 20.4 : -11.2 }))
const cardData = {
  episode: 'EP998', draft: true, canonical_frozen_calls_sha256: null, dates: { drafted_at: '2026-10-16T12:00:00.000Z', selection_slot_date: '2026-10-16',
    as_of: '2026-10-16', actual_start: '2026-10-12', price_start: '2026-10-08', prediction_start: '2026-10-19', prediction_end: '2026-10-23',
    prediction_sessions: ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23'] },
  q1_research_issuance: { state: 'CASH' }, q4_disclosure: null, ranking,
  hybrid_selection_authority: { contract_version: HYBRID_QUADRANT_SELECTION_CONTRACT, copy_bindings: {
    cover_q1_count: { value: 0 }, cover_non_q1_count: { value: 5 }, cover_kicker: { value: 45 } } },
  score: { source_episode: 'EP996', items: [{ stock: '9811 合成己', slot: '雙賣，流出要避', verdict: '中', published_return_pct: -11.2,
    excess_pp: -10, return_basis: 'previous_close_to_friday_close_total_return' }] },
}
const options = { revealWindows: { evaluation: { start: '2026-10-12', end: '2026-10-16' }, price: { start: '2026-10-08', end: '2026-10-16' } } }

function contrast(foreground, background) {
  const luminance = rgb => rgb.map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
  const a = luminance(foreground), b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

test('final browser projection keeps Q1 semantics and negative signs readable inside equal quadrants', async () => {
  const dir = fs.mkdtempSync(path.join(process.env.PRESENTATION_TEST_ROOT ?? os.tmpdir(), 'presentation-browser-'))
  let browser
  try {
    const errors = []
    for (const option of [{}, { channel: 'chromium' }, { channel: 'chrome' }]) {
      try { browser = await chromium.launch(option); break } catch (error) { errors.push(error.message) }
    }
    assert.ok(browser, errors.join('\n'))
    const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } })
    for (const [issuance, expected] of [
      [{ state: 'CASH' }, '不選股'],
      ...[false, true].map(mutually_signed => [{ state: 'MISSED_ISSUANCE', research_conclusion: { kind: 'STOCK', mutually_signed } }, '有候選']),
      ...['VOID_SOURCE', 'VOID_CALENDAR'].map(state => [{ state, research_conclusion: { kind: 'CASH', mutually_signed: false } }, '未發行']),
    ]) {
      const html = path.join(dir, 'card.html')
      fs.writeFileSync(html, renderFridayCarouselHtml({ ...cardData, q1_research_issuance: issuance }, options))
      await page.goto(pathToFileURL(html).href)
      await page.evaluate(() => document.fonts.ready)
      const measured = await page.evaluate(() => {
        const card = document.querySelector('[data-role="quadrants"]'), grid = card.querySelector('.quad-list'), style = getComputedStyle(grid)
        const rgb = color => color.match(/\d+/gu).map(Number)
        const prices = [...card.querySelectorAll('.q-price')].map(e => {
          const s = getComputedStyle(e), r = e.getBoundingClientRect(), q = e.closest('.quad').getBoundingClientRect()
          const name = e.closest('.q-stock').querySelector('.q-name').getBoundingClientRect()
          const range = document.createRange(); range.selectNodeContents(e); const glyph = range.getBoundingClientRect()
          return { text: e.innerText, family: s.fontFamily, weight: Number(s.fontWeight), size: s.fontSize, color: rgb(s.color),
            inQuad: glyph.left >= q.left && glyph.right <= q.right && glyph.top >= q.top && glyph.bottom <= q.bottom,
            separated: name.right + 8 <= r.left }
        })
        return { text: card.innerText, heading: card.querySelector('[data-quadrant="1"] h3').innerText,
          quads: [...card.querySelectorAll('.quad')].map(e => { const r = e.getBoundingClientRect(); return { width: r.width, height: r.height } }),
          columns: style.gridTemplateColumns, rows: style.gridTemplateRows, gap: style.gap, prices,
          background: rgb(getComputedStyle(card).backgroundColor), fontLoaded: document.fonts.check('700 27px PlexMonoB') }
      })
      assert.equal(measured.heading, expected, JSON.stringify(issuance))
      assert.equal((measured.text.match(new RegExp(expected, 'gu')) ?? []).length, 1)
      assert.doesNotMatch(measured.text, /本週研究結論|未正式發行|雙方未簽核/u)
      assert.equal(measured.quads.length, 4)
      assert.ok(measured.quads.every(q => q.height === 280 && q.width === measured.quads[0].width))
      assert.equal(measured.rows, '280px 280px')
      assert.equal(measured.gap, '26px 28px')
      assert.ok(measured.fontLoaded)
      const negatives = measured.prices.filter(p => p.text.startsWith('−'))
      assert.equal(negatives.length, 4)
      for (const price of measured.prices) {
        assert.equal(price.size, '27px')
        assert.ok(price.inQuad && price.separated, JSON.stringify(price))
      }
      for (const price of negatives) {
        assert.match(price.family, /PlexMonoB/u)
        assert.ok(price.weight >= 700)
        assert.ok(contrast(price.color, measured.background) >= 12, JSON.stringify(price))
      }
    }
  } finally {
    await browser?.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
