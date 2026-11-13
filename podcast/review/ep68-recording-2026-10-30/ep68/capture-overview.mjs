import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here=path.dirname(fileURLToPath(import.meta.url))
const browser=await chromium.launch({headless:true})
const checks=[]
try{
  for(const width of [1280,390]){
    const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1})
    await page.goto(`file://${path.join(here,'EP68-圖卡總覽.html')}`,{waitUntil:'networkidle'})
    await page.evaluate(()=>document.fonts.ready)
    await page.evaluate(async()=>{const imgs=[...document.querySelectorAll('figure.card img')];for(const img of imgs){img.loading='eager';await img.decode()}})
    const result=await page.evaluate(()=>({imageCount:document.querySelectorAll('figure.card img').length,loaded:[...document.querySelectorAll('figure.card img')].filter(x=>x.complete&&x.naturalWidth>0).length,horizontalOverflow:document.documentElement.scrollWidth>innerWidth,scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth}))
    if(result.imageCount!==14||result.loaded!==14||result.horizontalOverflow)throw Error(JSON.stringify({width,result}))
    if(width===1280)await page.screenshot({path:path.join(here,'EP68-圖卡總覽.png'),fullPage:true})
    checks.push({width,...result})
    await page.close()
  }
}finally{await browser.close()}
fs.writeFileSync(path.join(here,'visual-qa-v2.json'),JSON.stringify({checks},null,2)+'\n')
console.log(JSON.stringify({checks}))
