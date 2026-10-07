import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { assertRelaySurface } from './tests/relay-ui-contract.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
const expectedMonths = ['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']
const expectedChains = ['ai-server', 'advanced-packaging', 'hbm', 'pcb-ccl', 'heavy-electrical', 'two-nanometer']
const browser = await chromium.launch({ headless: true, args: ['--allow-file-access-from-files'], ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH} : {}) })
const errors = []
async function assertResearchOnlyLabels(page) {
  const labels = await page.locator('.wave-node, .wave-agenda-point').allTextContents()
  assert.doesNotMatch(labels.join('\n'), /持有中|已持有|半年滿倉|買入指令/, 'research labels must not impersonate portfolio status or trading instructions')
}
try {
  for (const width of [1366, 390, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 960 }, reducedMotion: 'reduce' })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href + '#trade-map')
    assert.equal(await page.locator('#trade-map').count(), 1)
    assert.equal(await page.locator('#price-risk').count(), 1)
    assert.match(await page.locator('#trade-map h2').innerText(), /半年產業波段/)
    assert.doesNotMatch(await page.locator('#trade-map').innerText(), /94元|100元|112元/)
    const entry = page.locator('.hero .wave-timeline-entry')
    assert.equal(await entry.count(), 1)
    assert.equal(await entry.isVisible(), true, 'mobile needs a visible entry outside hidden navigation')
    assert.equal(await entry.getAttribute('href'), '#trade-map')
    assert.equal(await page.locator('#waveFullTable').getAttribute('open'), null, 'research matrix starts folded')
    assert.deepEqual(await page.locator('#waveHorizon button').evaluateAll((buttons) => buttons.map((b) => b.dataset.waveMonth)), expectedMonths)
    await assertRelaySurface(page)
    assert.equal(await page.locator('#waveResearchLibrary').getAttribute('open'), null)
    assert.match(await page.locator('#relayTitle').innerText(), /原主線.*候補/s)
    const initialJudgment = await page.locator('#relayResult').innerText()
    for (const month of expectedMonths) {
      await page.locator(`[data-wave-month="${month}"]`).click()
      assert.equal(await page.locator('#waveDetail').getAttribute('data-month'), month)
      assert.equal(await page.locator('#relayResult').innerText(), initialJudgment, 'reading another month cannot change the research judgment')
    }
    for (const key of ['evidence', 'entry', 'advantage']) await page.locator(`[data-relay-input="${key}"]`).check()
    assert.match(await page.locator('#relayResult').innerText(), /原主線仍有效時也能比較|甲材仍有效時也能比較/)
    await page.locator('[data-relay-input="price"]').check()
    assert.match(await page.locator('#relayResult').innerText(), /先退出.*另立新交易計畫/s)
    await page.locator('#relayReset').click()
    await page.locator('#waveFullTable > summary').click()
    assert.equal(await page.locator('#waveTimeline td').evaluateAll((cells) => cells.every((c) => ['none', 'normal'].includes(getComputedStyle(c, '::before').content) && ['none', 'normal'].includes(getComputedStyle(c, '::after').content))), true, 'industry rows must not create holding lines or future arrows')
    assert.deepEqual(await page.locator('#waveTimeline tbody tr').evaluateAll((rows) => rows.map((r) => r.dataset.waveChain)), expectedChains)
    assert.deepEqual(await page.locator('.wave-node[data-chain="ai-server"]').evaluateAll((buttons) => buttons.map((b) => b.dataset.month)), expectedMonths)
    assert.equal(await page.locator('.wave-node').count(), 36)
    await assertResearchOnlyLabels(page)
    if (width === 1366) {
      await page.locator('.wave-node').first().evaluate((el) => {
        const marker = document.createElement('span')
        marker.dataset.negativeControl = 'holding-label'
        marker.textContent = '持有中／半年滿倉'
        el.append(marker)
      })
      await assert.rejects(() => assertResearchOnlyLabels(page), /research labels must not impersonate/, 'injected holding labels must trip the same gate')
      await page.locator('[data-negative-control="holding-label"]').evaluate((el) => el.remove())
      await assertResearchOnlyLabels(page)
    }
    assert.equal(await page.locator('.wave-history-brake').isVisible(), true, 'historical limit stays outside collapsed details')
    assert.equal(await page.locator('.wave-node[data-chain="advanced-packaging"][data-month="2026-09"]').getAttribute('data-proxy'), 'true')
    for (const chain of expectedChains) for (const month of expectedMonths) {
      const button = page.locator(`.wave-node[data-chain="${chain}"][data-month="${month}"]`)
      await button.click()
      assert.equal(await page.locator('.wave-node[aria-pressed="true"]').count(), 1)
      assert.equal(await page.locator('#waveDetail').getAttribute('data-chain'), chain)
      assert.equal(await page.locator('#waveDetail').getAttribute('data-month'), month)
      assert.equal(await page.locator('#waveDetail .wave-decision-grid section').count(), 4)
      assert.match(await page.locator('#waveDetail').innerText(), /尚未計算，不能判定是否發動/)
      assert.match(await page.locator('#waveDetail .wave-peers').innerText(), /台積電|鴻海|Micron|台光電|華城/)
      assert.match(await page.locator('#waveDetail .wave-decision-grid section').last().innerText(), /價格/)
      assert.match(await page.locator('#waveDetail .wave-condition-scope').innerText(), /全期共用/)
      assert.doesNotMatch(await page.locator('#waveDetail h4').allTextContents().then((x) => x.join(' ')), /已持有/)
      assert.equal(await page.locator('#relayResult').innerText(), initialJudgment, '36 research points never change holdings or decisions')
      if (['hbm', 'two-nanometer', 'heavy-electrical', 'advanced-packaging'].includes(chain)) assert.match(await page.locator('#waveDetail .wave-condition-scope').innerText(), /不直接套用/)
      for (const a of await page.locator('#waveDetail details a').evaluateAll((links) => links.map((el) => el.href))) assert.ok(a.startsWith('https://'), a)
    }
    await page.locator('.wave-node[data-chain="hbm"][data-month="2026-09"]').click()
    assert.match(await page.locator('#waveDetail').innerText(), /2026-10-01\(Thu\) 04:30/)
    await page.locator('.wave-node[data-chain="pcb-ccl"][data-month="2027-02"]').click()
    assert.match(await page.locator('#waveDetail').innerText(), /合併營收需等三月/)
    await page.locator('.wave-node[data-chain="advanced-packaging"][data-month="2026-09"]').click()
    assert.match(await page.locator('#waveDetail').innerText(), /公司總量旁證/)
    const keyButton = page.locator('.wave-node[data-chain="heavy-electrical"][data-month="2026-11"]')
    await keyButton.focus()
    await page.keyboard.press('Enter')
    assert.equal(await keyButton.getAttribute('aria-pressed'), 'true')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `page overflow ${width}`)
    // Table scroll is allowed, whole-page scroll is not. Ensure final month is reachable.
    await page.locator('.wave-node[data-chain="heavy-electrical"][data-month="2027-02"]').click()
    assert.equal(await page.locator('#waveDetail').getAttribute('data-month'), '2027-02')
    const hashes = await page.locator('#trade-map a[href^="#"]').evaluateAll((links) => links.map((a) => a.hash))
    for (const hash of hashes) assert.equal(await page.locator(hash).count(), 1, `broken local link ${hash}`)
    await page.locator('.wave-node[data-chain="heavy-electrical"][data-month="2026-11"]').click()
    await page.locator('.wave-timeline-scroll').evaluate((el) => { el.scrollLeft = 0 })
    await page.locator('#trade-map').scrollIntoViewIfNeeded()
    await page.locator('#trade-map').screenshot({ path: path.join(root, 'qa', `wave-timeline-${width}.png`), style: '.site-header { visibility: hidden !important; }' })
    await page.locator('#waveFullTable > summary').click()
    await page.locator('.relay-desk').screenshot({ path: path.join(root, 'qa', `relay-desk-${width}.png`), style: '.site-header{display:none!important}.relay-live-summary{position:static!important}' })
    if (width === 1366) {
      await page.locator('#waveFullTable > summary').click()
      // Runtime negative control: missing a calendar entry must not erase research limits.
      await page.evaluate(() => {
        const data = JSON.parse(JSON.stringify(window.__INDUSTRY_MAP_DATA__))
        const september = data.overview.receipt_calendar.months.find((m) => m.month === '2026-09')
        september.entries = september.entries.filter((e) => e.chain_id !== 'ai-server')
        data.overview.receipt_calendar.activation_gate.label = '測試用資料狀態變更'
        data.overview.research_status.counter_evidence = ['測試用反證原文']
        window.__INDUSTRY_MAP_DATA__ = data
        document.querySelector('#waveTimeline').innerHTML = ''
        document.querySelector('#waveHistory').innerHTML = ''
      })
      await page.evaluate(fs.readFileSync(path.join(root, 'assets/wave-timeline.js'), 'utf8'))
      assert.equal(await page.locator('.wave-empty').count(), 1)
      assert.equal(await page.locator('.wave-node').count(), 35)
      assert.match(await page.locator('#waveActivation').textContent(), /測試用資料狀態變更/)
      assert.match(await page.locator('#waveHistory').textContent(), /測試用反證原文/)
      await page.locator('.wave-node[data-chain="hbm"][data-month="2026-09"]').click()
      assert.match(await page.locator('.wave-detail-tag').textContent(), /測試用資料狀態變更/)
      // Sources and optional research panels fail independently from the timeline.
      await page.evaluate(() => {
        const data = window.__INDUSTRY_MAP_DATA__
        delete data.overview.receipt_calendar.activation_gate
        delete data.overview.research_status
        const entry = data.overview.receipt_calendar.months.find((m) => m.month === '2026-09').entries.find((e) => e.chain_id === 'hbm')
        entry.source_ids.push('intentional-missing-source')
        document.querySelector('#waveTimeline').innerHTML = ''
      })
      await page.evaluate(fs.readFileSync(path.join(root, 'assets/wave-timeline.js'), 'utf8'))
      assert.equal(await page.locator('.wave-node').count(), 35)
      assert.match(await page.locator('#waveActivation').textContent(), /研究門檻資料待恢復/)
      assert.match(await page.locator('#waveHistory').textContent(), /歷史研究資料待恢復/)
      await page.locator('.wave-node[data-chain="hbm"][data-month="2026-09"]').click()
      assert.match(await page.locator('#waveDetail').textContent(), /部分來源連結待修復/)
      assert.doesNotMatch(await page.locator('#waveDetail').textContent(), /本月延續前次追蹤，未另排共同/)
      assert.ok(await page.locator('#waveDetail details a').count() > 0, 'valid sources survive alongside broken references')
      await page.evaluate(() => {
        document.querySelector('#waveActivation').remove()
        document.querySelector('#waveHistory').remove()
        document.querySelector('#waveTimeline').innerHTML = ''
      })
      await page.evaluate(fs.readFileSync(path.join(root, 'assets/wave-timeline.js'), 'utf8'))
      assert.equal(await page.locator('.wave-node').count(), 35, 'missing optional DOM panels must not erase timeline')
      await page.evaluate(() => {
        window.__INDUSTRY_MAP_DATA__.overview.receipt_calendar.activation_gate = { status: 'active', label: '測試：研究門檻通過' }
        document.querySelector('#waveTimeline').innerHTML = ''
      })
      await page.evaluate(fs.readFileSync(path.join(root, 'assets/wave-timeline.js'), 'utf8'))
      assert.match(await page.locator('.wave-detail-tag').textContent(), /研究門檻通過/)
      assert.equal(await page.locator('[data-holding], [data-portfolio], [data-trade-executed]').count(), 0, 'a passing research gate cannot invent a transaction')
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('PASS wave timeline: conditional relay, one six-month axis, folded 36-point matrix, independent research/transactions, 3 viewports and negative controls')
} finally { await browser.close() }
