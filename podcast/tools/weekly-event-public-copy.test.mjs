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

test('EP64 pending source identity does not claim approval; earlier and future episodes retain prior rules', () => {
 const footers=html=>[...html.matchAll(/<footer class="foot">([\s\S]*?)<\/footer>/gu)].slice(1).map(m=>m[1])
 for (const episode of ['EP62','EP64','EP66']) {
  const data=buildWeeklyTaiwanWatch(eventReviewFixture(episode)),before=JSON.stringify(data)
  const pending=renderWeeklyTaiwanWatchHtml(data),approved=renderWeeklyTaiwanWatchHtml(data,{reviewStatus:'approved'})
  if(episode==='EP66'){
   assert.ok(footers(pending).every(s=>!s.includes('交叉：') && !s.includes('官方：')))
   assert.ok(footers(approved).every(s=>s.includes('交叉：') && s.includes('官方：')))
  } else {
   assert.ok(footers(pending).every(s=>s.includes('交叉：') && s.includes('官方：')))
   assert.deepEqual(footers(pending),footers(approved))
  }
  assert.match(pending,/data-review-status="pending"/u)
  assert.match(pending,/data-preview="true"/u)
  assert.match(pending,/開發預覽 EP\./u)
  assert.doesNotMatch(approved,/data-preview="true"|開發預覽 EP\./u)
  assert.equal(JSON.stringify(data),before)
 }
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

test('source preview removes automatic fact summaries and rejects approval', () => {
  const data = buildWeeklyTaiwanWatch(eventReviewFixture('EP64'))
  const before = JSON.stringify(data)
  const sourceOmissions = new Set([data.cards[0].event_id])
  const html = renderWeeklyTaiwanWatchHtml(data, { sourceOmissions })
  assert.match(html, /data-source-preview="true"/u)
  assert.match(html, /<p class="fact" data-fact><\/p>/u)
  assert.equal(JSON.stringify(data), before)
  assert.throws(() => renderWeeklyTaiwanWatchHtml(data, { sourceOmissions, reviewStatus: 'approved' }), /只能用 pending/u)
})

test('pending event previews are visibly distinguished from approved output', () => {
  const data = buildWeeklyTaiwanWatch(eventReviewFixture('EP64'))
  const pending = renderWeeklyTaiwanWatchHtml(data)
  assert.match(pending, /data-preview="true"/u)
  assert.match(pending, /開發預覽 EP\./u)
  const approved = renderWeeklyTaiwanWatchHtml(data, { reviewStatus: 'approved' })
  assert.doesNotMatch(approved, /data-preview="true"|開發預覽 EP\./u)
})
