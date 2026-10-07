import assert from 'node:assert/strict'

// Author's acceptance boundary: one decision, not six simultaneous positions.
// This checks the rendered surface, independently of the calendar's data length.
export async function assertRelaySurface(page) {
  assert.equal(await page.locator('#trade-map #price-risk').count(), 1, 'exit mechanism must live inside the half-year decision map')
  assert.equal(await page.locator('.trade-lesson, .trade-axis, [data-trade-scenario]').count(), 0, 'retired hypothetical price lesson must not survive in a collapsed panel')
  assert.equal(await page.locator('.wave-agenda-point:visible').count(), 0, 'six equal industry cards cannot masquerade as the current allocation')
  assert.equal(await page.locator('#relayCase [data-relay-role="incumbent"]:visible').count(), 1, 'one explicit teaching incumbent')
  assert.equal(await page.locator('#relayCase [data-relay-role="candidate"]:visible').count(), 1, 'one explicit teaching challenger')
  assert.equal(await page.locator('#relayCase [data-relay-role="cash"]:visible').count(), 1, 'cash remains a distinct exit branch')
  assert.match(await page.locator('#relayCase').innerText(), /教學假設/)
}
