import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const root = path.dirname(fileURLToPath(import.meta.url))
const overview = JSON.parse(fs.readFileSync(path.join(root, 'data/overview.json'), 'utf8'))
const chains = overview.chain_files.map((f) => JSON.parse(fs.readFileSync(path.join(root, 'data/chains', f), 'utf8')))
const course = fs.readFileSync(path.join(root, 'course-plan.md'), 'utf8')
const schedule = course.split('## 90 分鐘主時程')[1]?.split('\n## ')[0] || ''
const route = [...schedule.matchAll(/^\| (\d+)–(\d+) \|/gm)].map(m => [Number(m[1]),Number(m[2])])
assert.equal(route.length,9)
assert.deepEqual(route[0],[0,15])
assert.deepEqual(route.at(-1),[85,90])
const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'], ...(executablePath ? {executablePath} : {}) })
const errors = []
try {
  for (const width of [1366, 390]) {
    const page = await browser.newPage({ viewport: { width, height: width === 1366 ? 768 : 844 }, reducedMotion: 'reduce' })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(pathToFileURL(path.join(root, 'index.html')).href)
    assert.match(await page.locator('.hero .eyebrow').innerText(), /先看 9\/18 觀察器/)
    assert.match(await page.locator('.hero-meta').innerText(), /20 方向估值價格 2026-09-18\(Fri\)/)
    assert.doesNotMatch(await page.locator('.hero').innerText(), /55 分鐘|六堂課/)
    assert.deepEqual(await page.locator('.lecture-route li').evaluateAll((items) => items.map((e) => [Number(e.dataset.lectureStart), Number(e.dataset.lectureEnd)])), route)
    for (const hash of await page.locator('.lecture-route a[href^="#"]').evaluateAll((links) => links.map((e) => e.hash))) assert.equal(await page.locator(hash).count(), 1, `lecture route broken: ${hash}`)
    assert.equal(await page.locator('#lecturePollAnswer').isVisible(), false)
    await page.locator('[data-demand-answer="134"]').click()
    assert.match(await page.locator('#lecturePollAnswer').innerText(), /最終採購是 100 億.*教學假設/)
    await page.locator('[data-demand-answer="100"]').click()
    assert.match(await page.locator('#lecturePollAnswer').innerText(), /^答對了/)
    assert.equal(await page.locator('[data-demand-answer][aria-pressed="true"]').count(), 1)
    await page.locator('#lecture').screenshot({ path: path.join(root, 'qa', `lecture-route-${width}.png`), style: '.site-header { visibility: hidden !important; }' })
    for (const chain of chains) {
      await page.locator(`[role="tab"][data-chain-id="${chain.id}"]`).click()
      assert.equal(await page.locator('.lesson-opening > p').innerText(), chain.overview.plain)
      assert.equal(await page.locator('.lesson-analogy p').innerText(), chain.teaching.analogy.image)
      assert.equal(await page.locator('.competition-card').count(), 3)
      if (chain.competition.ranking_metric?.note) {
        assert.equal(await page.locator('.comparison-source-note > span').innerText(), chain.competition.ranking_metric.note, 'comparison denominator must be visible on the projection, not only in the source')
      }
      assert.equal(await page.locator('.lesson-nav a').count(), 4)
      for (const a of await page.locator('.lesson-nav a').all()) {
        const target = await a.getAttribute('href')
        assert.equal(await page.locator(target).count(), 1, `lesson route missing: ${target}`)
        await a.click()
        const box = await page.locator(target).boundingBox()
        assert.ok(box && box.y >= -1 && box.y < (width === 1366 ? 768 : 844), `lesson target offscreen: ${target}`)
      }
      const targets = ['.object-explainer', '.teaching-block', '.competition-block', '.exercise-card']
      const positions = await Promise.all(targets.map((s) => page.locator(s).evaluate((e) => e.getBoundingClientRect().top)))
      assert.ok(positions.every((v, i) => i === 0 || v > positions[i - 1]), `${chain.id}: route must follow product → economics → company → practice`)
      assert.match(await page.locator('.exercise-card > span').innerText(), chain.id === 'two-nanometer' ? /年報判讀練習/ : /教學假設/)
      assert.equal(await page.locator('#exerciseAnswer').isVisible(), false)
      await page.locator('.reveal-answer').click()
      assert.equal(await page.locator('#exerciseAnswer').isVisible(), true)
      assert.equal(await page.locator('#exerciseAnswer > b').innerText(), chain.teaching.class_exercise.answer)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${chain.id}: whole-page overflow at ${width}`)
      assert.doesNotMatch(await page.locator('#chainPanel').innerText(), /WORKING CAPITAL|MARGIN BRIDGE|DIRECT PAYER|LEARNING OBJECTIVES/)
      await page.locator('#chainPanel').evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
      await page.screenshot({ path: path.join(root, 'qa', `lesson-start-${chain.id}-${width}.png`) })
    }
    // Projection has the same content and six modules; changing venue creates no fork.
    await page.locator('#classroomToggle').click()
    assert.equal(await page.locator('body').evaluate((e) => e.classList.contains('classroom-mode')), true)
    assert.equal(await page.locator('.chain-tab').count(), 6)
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('body').evaluate((e) => e.classList.contains('classroom-mode')), false)
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('PASS course teaching: 90-minute route, interactive count-once poll, 6 extension modules × desktop/mobile, four-step route, correctly labelled exercises, projection, Chinese labels, no page errors/overflow')
} finally { await browser.close() }
