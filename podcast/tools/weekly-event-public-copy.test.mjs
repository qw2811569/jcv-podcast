import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import test from 'node:test'
import { chromium } from 'playwright'
import { eventReviewFixture } from './lib/weekly-taiwan-watch.fixture.mjs'
import { buildWeeklyTaiwanWatch } from './lib/weekly-taiwan-watch.mjs'
import { renderWeeklyTaiwanWatchHtml } from './lib/weekly-taiwan-watch-render.mjs'
import { playwrightLaunchOptions } from './lib/episode-artifacts.mjs'

test('pending event cards do not claim cross-verification, approved cards retain source labels', () => {
 const data=buildWeeklyTaiwanWatch(eventReviewFixture('EP64'))
 const before=JSON.stringify(data)
 const footers=html=>[...html.matchAll(/<footer class="foot">([\s\S]*?)<\/footer>/gu)].slice(1).map(m=>m[1])
 assert.ok(footers(renderWeeklyTaiwanWatchHtml(data)).every(s=>!s.includes('交叉：') && !s.includes('官方：')))
 assert.ok(footers(renderWeeklyTaiwanWatchHtml(data,{reviewStatus:'approved'})).every(s=>s.includes('交叉：')))
 assert.equal(JSON.stringify(data),before)
})
test('event headline preserves its intended newline in the real browser', async () => {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'event-lines-'))
 const browser=await chromium.launch(playwrightLaunchOptions(chromium))
 try {
  const data=buildWeeklyTaiwanWatch(eventReviewFixture('EP64'))
  data.cards[0].headline='台積電收2,420，\n沒守住2,550' // synthetic layout case, no real event output
  const file=path.join(root,'index.html');fs.writeFileSync(file,renderWeeklyTaiwanWatchHtml(data))
  const page=await browser.newPage();await page.goto(pathToFileURL(file).href);await page.evaluate(()=>document.fonts.ready)
  assert.equal(await page.locator('.event-card h1').first().innerText(),'台積電收2,420，\n沒守住2,550')
 }finally{await browser.close();fs.rmSync(root,{recursive:true,force:true})}
})
