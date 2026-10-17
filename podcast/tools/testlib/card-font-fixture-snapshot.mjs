// Test-only native font pinning for portable browser fixtures. All production
// binary, metadata, declaration and platform-font checks remain enabled.
import fs from 'node:fs'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { installCardFontResourceTracker, readCardFontIntegrity } from '../lib/card-font-integrity.mjs'
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
export async function fixtureFontPin(html) {
 const browser=await chromium.launch({headless:true})
 try {
  const page=await browser.newPage({viewport:{width:1080,height:1080},deviceScaleFactor:1})
  const tracker=await installCardFontResourceTracker(page)
  await page.goto(pathToFileURL(html).href,{waitUntil:'networkidle'});await page.evaluate(()=>document.fonts.ready)
  const actual=await readCardFontIntegrity(page,tracker)
  const required=new Set(actual.platformFonts.filter(f=>!f.isCustomFont).map(f=>f.postScriptName))
  const files=execFileSync('fc-list',['--format','%{file}\n'],{encoding:'utf8'}).trim().split('\n')
  const systemFontFiles=[]
  for(const file of new Set(files)) {
   const names=execFileSync('fc-scan',['--format','%{postscriptname}\n',file],{encoding:'utf8'}).trim().split(/[\n,]/u)
   const used=names.filter(n=>required.has(n));if(!used.length)continue
   const real=fs.realpathSync(file);systemFontFiles.push({postScriptNames:used,path:real,sha256:hash(fs.readFileSync(real))});for(const name of used)required.delete(name)
  }
  if(required.size)throw Error(`Fixture native fonts unresolved: ${[...required].join(',')}`)
  return {...actual.hashes,systemFontFiles}
 } finally {await browser.close()}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(await fixtureFontPin(process.argv[2])))
