import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { approvedWithdrawPolicy, assertWithdrawPolicy, approvedExitSurfaceCopy, assertExitSurfaceCopy } from './tests/withdraw-policy.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
const overview = JSON.parse(fs.readFileSync(path.join(root, 'data/overview.json'), 'utf8'))
const entries = overview.receipt_calendar.months.flatMap((month) => month.entries)
assert.equal(entries.length, 42, 'review expected calendar coverage if its size changes')
for (const entry of entries) {
  if (entry.no_receipt_reason !== null) {
    assert.equal(typeof entry.no_receipt_reason, 'string', 'missing no-receipt reason is not a placeholder')
    assert.equal(entry.withdraw_if, null, 'placeholder must not invent exit advice')
  } else assertWithdrawPolicy(entry.withdraw_if)
}
const rejected = JSON.parse(fs.readFileSync(path.join(root, 'tests/withdraw-policy-rejected.json'), 'utf8'))
assert.equal(approvedWithdrawPolicy, rejected.approved_policy, 'independent reviewed fixture must agree with policy')
assert.deepEqual(approvedExitSurfaceCopy, rejected.approved_surfaces, 'independent reviewed fixture must agree with surface policy')
assert.doesNotThrow(() => assertWithdrawPolicy(rejected.approved_policy))
for (const fixture of rejected.cases) {
  assert.throws(() => assertWithdrawPolicy(fixture.text), { code: 'ERR_ASSERTION' }, `must reject ${fixture.id}`)
}

// Legacy command name retained; the numeric toy lesson has been retired by the author.
const { assertRelaySurface } = await import('./tests/relay-ui-contract.mjs')
const inputKeys = ['price', 'thesis', 'reduce', 'evidence', 'entry', 'advantage']
const browser = await chromium.launch({ headless: true, args: ['--allow-file-access-from-files'], ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH} : {}) })
const errors = []
try {
  for (const width of [1366, 390, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href + '#price-risk')
    await assertRelaySurface(page)
    assertExitSurfaceCopy(await page.locator('#relayExitPolicy').innerText(), '#relayExitPolicy')
    const controls = page.locator('#relayCase [data-relay-input]')
    assert.equal(await controls.count(), 6)
    assert.equal(await page.locator('#relayResult').getAttribute('data-decision'), 'keep')
    // A real click and keyboard action must reach the same independent-exit path.
    await page.locator('[data-relay-input="price"]').check()
    assert.equal(await page.locator('#relayResult').getAttribute('data-decision'), 'exit')
    await page.locator('#relayReset').click()
    await page.locator('[data-relay-input="thesis"]').focus()
    await page.keyboard.press('Space')
    assert.equal(await page.locator('#relayResult').getAttribute('data-decision'), 'exit')
    await page.locator('#relayReset').click()
    // Full finite input domain, observed through rendered output; oracle from the
    // three-stage teaching policy, not from production JS or the displayed result.
    const counts = { keep: 0, reduce: 0, exit: 0, relay: 0 }
    for (let mask = 0; mask < 64; mask++) {
      await controls.evaluateAll((els, values) => {
        for (const el of els) el.checked = values[el.dataset.relayInput]
        els[0].dispatchEvent(new Event('change', { bubbles: true }))
      }, Object.fromEntries(inputKeys.map((key, bit) => [key, Boolean(mask & (1 << bit))])))
      const expected = (mask & 3) !== 0 ? 'exit' : (mask & 4) !== 0 ? 'reduce' : mask === 56 ? 'relay' : 'keep'
      const actual = await page.locator('#relayResult').getAttribute('data-decision')
      assert.equal(actual, expected, `${width}/mask=${mask}: independent risk exits precede reduction and challenger comparison`)
      counts[actual]++
      assert.equal(await page.locator('#relayCase [data-relay-role].is-current').count(), 1)
    }
    assert.deepEqual(counts, { keep: 7, reduce: 8, exit: 48, relay: 1 })
    await page.locator('#relayReset').click()
    const initial = await page.locator('#relayResult').innerText()
    for (const key of ['evidence', 'entry', 'advantage']) await page.locator(`[data-relay-input="${key}"]`).check()
    assert.equal(await page.locator('#relayResult').getAttribute('data-decision'), 'relay')
    await page.locator('[data-relay-input="price"]').check()
    assert.match(await page.locator('#relayResult').innerText(), /先退出.*另立新交易計畫/s)
    // Source reading never commits a trade, rotates the teaching actors or resets inputs.
    const decisionBeforeReading = await page.locator('#relayResult').innerText()
    const actorsBeforeReading = await page.locator('#relayCase [data-relay-role] h4').allTextContents()
    for (const month of ['2026-09','2026-10','2026-11','2026-12','2027-01','2027-02']) {
      await page.locator(`[data-wave-month="${month}"]`).click()
      assert.equal(await page.locator('#relayResult').innerText(), decisionBeforeReading)
      assert.deepEqual(await page.locator('#relayCase [data-relay-role] h4').allTextContents(), actorsBeforeReading)
      assert.equal(await page.locator('[data-relay-input="price"]').isChecked(), true)
    }
    assert.equal(await page.locator('#waveCalendarLibrary').getAttribute('open'), null)
    assert.equal(await page.locator('#receiptCalendarPanel .calendar-entry:visible').count(), 0)
    await page.locator('#waveCalendarLibrary > summary').click()
    assert.equal(await page.locator('#receiptCalendarPanel .calendar-entry:visible').count(), 6)
    for (const selector of Object.keys(approvedExitSurfaceCopy)) assertExitSurfaceCopy(await page.locator(selector).innerText(), selector)
    for (const fixture of rejected.rejected_surface_cases) {
      const surface = page.locator(fixture.selector)
      const original = await surface.innerText()
      await surface.evaluate((el, text) => { el.textContent = text }, fixture.text)
      await assert.rejects(async () => assertExitSurfaceCopy(await surface.innerText(), fixture.selector), { code: 'ERR_ASSERTION' })
      await surface.evaluate((el, text) => { el.textContent = text }, original)
    }
    await page.locator('#waveCalendarLibrary > summary').click()
    await page.locator('#relayReset').click()
    assert.equal(await page.locator('#relayResult').innerText(), initial)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `page overflow ${width}`)
    // Full-element evidence is a static layout capture. Sticky feedback is
    // verified separately in real viewport click witnesses, not this tall crop.
    await page.locator('#relayCase').screenshot({ path: path.join(root, 'qa', `relay-desk-${width}.png`), style: '.site-header{display:none!important}.relay-live-summary{position:static!important}' })
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('PASS integrated relay: 64 input combinations × 3 viewports; OR exits, risk reduction priority, candidate AND gates, reading/decision isolation, reset, keyboard, folded reference and retired price lesson')
} finally { await browser.close() }
