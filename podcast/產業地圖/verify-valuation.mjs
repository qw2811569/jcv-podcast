import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
const root = path.dirname(fileURLToPath(import.meta.url))
const snapshot = JSON.parse(fs.readFileSync(path.join(root, 'data/valuation.json')))
const sourceOverview = JSON.parse(fs.readFileSync(path.join(root, 'data/overview.json')))
const companies = new Map()
for (const file of sourceOverview.chain_files) {
  const chain=JSON.parse(fs.readFileSync(path.join(root,'data/chains',file)))
  for (const member of chain.competition.members) {
    if (!companies.has(member.ticker)) companies.set(member.ticker, [])
    companies.get(member.ticker).push(chain.id)
  }
}
for(const extension of snapshot.extensions)for(const ticker of extension.tickers)companies.set(ticker,[extension.id])
function validate(data) {
  assert.equal(data.as_of, '2026-09-07')
  assert.equal(data.companies.length, 25)
  assert.deepEqual(data.companies.map(c=>c.ticker), [...companies.keys()])
  assert.equal(data.companies.reduce((n,c)=>n+c.chains.length,0),27)
  assert.equal(data.companies.find(c=>c.ticker==='6669').status,'corporate-action-basis-unverified')
  for (const c of data.companies) {
    assert.deepEqual(c.chains,companies.get(c.ticker))
    if (c.status!=='ready') {
      assert.equal(c.price,null)
      assert.deepEqual(c.metrics,{})
      assert.ok(c.pending_reason)
      continue
    }
    assert.ok(c.price>0)
    assert.deepEqual(Object.keys(c.metrics).sort(),['PB','PE','PS'])
    for(const [id,v] of Object.entries(c.metrics)) {
      if(v.status!=='ready') {
        if(c.ticker==='3363'&&id==='PE')assert.equal(v.status,'non-positive-reference-earnings')
        else {assert.equal(id,'PS');assert.equal(v.status,'share-count-disagreement')}
        assert.equal(v.current,null)
        assert.equal(v.percentile,null)
        assert.ok(v.pending_reason)
        continue
      }
      assert.equal(v.status,'ready')
      for(const k of ['current','p25','median','p75','n','percentile']) assert.ok(typeof v[k]==='number' && Number.isFinite(v[k]),`${c.ticker} ${id} ${k}`)
      assert.ok(v.current>0 && v.p25>0 && v.p25<=v.median && v.median<=v.p75)
      assert.ok(v.percentile>=0 && v.percentile<=100)
      assert.ok(v.sample_note)
      if(id==='PS') {
        assert.equal(v.n,36-(v.excluded_months?.length??0))
        if(c.ticker==='2327')assert.deepEqual(v.excluded_months,['2024-08'])
        if(c.ticker==='3363')assert.deepEqual(v.excluded_months,['2023-09','2023-10','2024-06'])
        if(c.ticker==='3189')assert.deepEqual(v.excluded_months,['2026-03'])
        assert.equal(v.inputs.date,data.as_of)
        assert.equal(v.inputs.price,c.price)
        assert.equal(v.inputs.revenue_start,'2025-08')
        assert.equal(v.inputs.revenue_end,'2026-07')
        assert.ok(Number.isSafeInteger(v.inputs.shares) && v.inputs.shares>0)
        assert.ok(Math.abs(v.inputs.price*v.inputs.shares/v.inputs.ttm_revenue-v.current)<1e-10)
      }
    }
  }
}
validate(snapshot)
for (const mutate of [d=>d.companies.find(c=>c.ticker==='6669').status='ready',d=>d.companies.find(c=>c.status==='overseas').price=1,d=>d.companies.find(c=>c.ticker==='2382').metrics.PS.current*=1000,d=>d.companies.find(c=>c.ticker==='2317').metrics.PS.current=0.4]) {
  const bad=structuredClone(snapshot); mutate(bad); assert.throws(()=>validate(bad))
}
// Neutral paper is allowed on the valuation desk only, not a new global theme.
const css=fs.readFileSync(path.join(root,'assets/industry-map.css'),'utf8')
for(const block of css.matchAll(/([^{}]+)\{([^{}]+)\}/g)) if(/#F7F5F2/i.test(block[2])) assert.ok(block[1].trim().startsWith('.valuation-'))
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})})
try {
  for(const [width,height] of [[1366,900],[390,844],[375,812]]) {
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'})
    const errors=[]; page.on('pageerror',e=>errors.push(e.message))
    await page.goto(pathToFileURL(path.join(root,'index.html')).href+'#valuation')
    await page.waitForSelector('#valuationCompany option', {state:'attached'})
    assert.equal(await page.locator('#valuationCompany').inputValue(),'2383')
    for(const theme of ['dark','light']) {
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme)
      for(const c of snapshot.companies) {
        await page.selectOption('#valuationCompany',c.ticker)
        assert.ok((await page.locator('.valuation-company').innerText()).includes(c.name))
        assert.equal(await page.locator('.valuation-marker').count(),Object.values(c.metrics).filter(v=>v.status==='ready').length)
        const sensitivity=page.locator('[data-sensitivity-ticker]')
        if(c.status==='ready'&&c.metrics.PE.status==='ready'){
          assert.equal(await sensitivity.getAttribute('data-sensitivity-ticker'),c.ticker)
          const parse=s=>Number(s.replaceAll(',','').replace(/[^0-9.]/g,''))
          assert.ok(Math.abs(parse(await page.locator('[data-reference-earnings]').innerText())-c.price/c.metrics.PE.current)<.006)
          assert.ok(Math.abs(parse(await page.locator('[data-required-earnings]').innerText())-c.price/c.metrics.PE.median)<.006)
          assert.ok((await sensitivity.innerText()).includes('非市場共識'))
          assert.ok((await sensitivity.innerText()).includes('資本利得為零'))
          if(c.metrics.PE.median>c.metrics.PE.current)assert.ok((await sensitivity.innerText()).includes('需要市場給更高倍數'))
          assert.ok((await page.locator('.valuation-example').innerText()).includes('1.2 × 0.7 ＝ 0.84'))
          const earningsFit=await page.locator('.valuation-earnings-pair b').evaluateAll(els=>els.every(el=>el.scrollWidth<=el.clientWidth+1))
          assert.ok(earningsFit,`${c.ticker} earnings figures fit ${width}`)
        }else assert.equal(await sensitivity.count(),0)
        if(c.status==='ready') for(const id of ['PE','PS','PB']) {
          const row=page.locator(`[data-valuation-metric="${id}"]`)
          if(c.metrics[id].status!=='ready') { assert.equal(await row.locator('.valuation-marker').count(),0); continue }
          assert.equal(Number(await row.getAttribute('data-percentile')),c.metrics[id].percentile)
          const geometry=await row.locator('.valuation-track').evaluate(el=>{const p=el.getBoundingClientRect(),m=el.querySelector('.valuation-marker').getBoundingClientRect();return ((m.x+m.width/2)-p.x)/p.width*100})
          assert.ok(Math.abs(geometry-c.metrics[id].percentile)<.2)
          const labels=await row.locator('.valuation-value-grid span').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,width:el.scrollWidth,client:el.clientWidth}}))
          for(let i=0;i<labels.length;i++) {
            assert.ok(labels[i].width<=labels[i].client+1, 'benchmark label fits')
            if(i) assert.ok(labels[i-1].right<=labels[i].left+1, 'benchmark labels do not overlap')
          }
        }
      }
      await page.selectOption('#valuationCompany','2382')
      assert.equal(await page.locator('#more-branches h4').count(),2)
      assert.equal(await page.locator('.coverage-company').count(),6)
      for(const c of snapshot.companies.filter(c=>c.research)){
        const link=page.locator(`.coverage-valuation-link[data-valuation-company="${c.ticker}"]`)
        const detail=link.locator('xpath=ancestor::details')
        await detail.locator('summary').click()
        await link.click()
        assert.equal(await page.locator('#valuationCompany').inputValue(),c.ticker)
        assert.ok((await page.locator('.valuation-company').innerText()).includes(c.name))
        await detail.evaluate(el=>{el.open=false})
      }
      assert.ok((await page.locator('#more-branches').innerText()).includes('共同封裝光學'))
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
      if(theme==='dark') await page.locator('#valuation').screenshot({path:path.join(root,`qa/valuation-${width}.png`)})
    }
    // Even if raw numbers are accidentally attached to a pending company, status gates rendering.
    await page.evaluate(()=>{const d=window.__INDUSTRY_MAP_DATA__.overview.valuation_lesson.companies; d.find(c=>c.ticker==='6669').metrics=structuredClone(d.find(c=>c.ticker==='2382').metrics)})
    await page.selectOption('#valuationCompany','6669')
    assert.equal(await page.locator('.valuation-marker').count(),0)
    for(const invalid of [0,-1,null,'invalid']){
      await page.evaluate(v=>{window.__INDUSTRY_MAP_DATA__.overview.valuation_lesson.companies.find(c=>c.ticker==='2383').metrics.PE.current=v},invalid)
      await page.selectOption('#valuationCompany','2383')
      assert.equal(await page.locator('[data-sensitivity-ticker]').count(),0,'invalid numeric input must not render a sensitivity')
      assert.equal(await page.locator('[data-valuation-metric="PE"] .valuation-marker').count(),0,'invalid numeric input must not render a ruler position')
    }
    assert.equal(errors.length,0,errors.join('\n'))
    await page.close()
  }
} finally { await browser.close() }
console.log('VALUATION_PASS companies=25 roles=27 metrics=PE,PS,PB viewports=1366,390,375 themes=2 company-theme-viewport-cases=150 numeric-negative-gates=4')
