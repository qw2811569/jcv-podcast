import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const require=createRequire(import.meta.url)
const { chromium }=require('/home/chenkuichen/app/jcv-podcast/node_modules/playwright')
const out=path.dirname(fileURLToPath(import.meta.url))
const url='https://claude.ai/share/8f329302-cb6b-4b4b-9a06-1172be569afc'
const r={schema:'owner-web-share-public-read/v1',started_at:new Date().toISOString(),url,anonymous_context:true,new_claude_conversations:0,responses:[],errors:[],result:null}
let browser
try {
 browser=await chromium.launch()
 const page=await browser.newPage({viewport:{width:1280,height:900}})
 page.on('response',res=>{if(res.url().startsWith('https://claude.ai/'))r.responses.push({url:res.url(),status:res.status()})})
 page.on('pageerror',e=>r.errors.push(String(e)))
 const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000})
 r.http_status=response?.status()??null
 await page.waitForTimeout(2000)
 const text=await page.locator('body').innerText()
 const html=await page.content()
 fs.writeFileSync(path.join(out,'share-visible-text.txt'),text)
 fs.writeFileSync(path.join(out,'share-public.html'),html)
 await page.screenshot({path:path.join(out,'share-public.jpg'),fullPage:true,type:'jpeg',quality:60})
 r.title=await page.title();r.visible_text_bytes=Buffer.byteLength(text);r.html_bytes=Buffer.byteLength(html)
 r.html_sha256=crypto.createHash('sha256').update(html).digest('hex')
 r.result=(r.http_status===200 && !/verify you are human|checking your browser|just a moment/i.test(text))?'PUBLIC_SHARE_LOADED_NOT_AUTHENTICATED_WEB_TOOL_PROOF':'PUBLIC_SHARE_ACCESS_BLOCKED'
}catch(error){r.result='PUBLIC_SHARE_READ_ERROR';r.errors.push(String(error))}
finally{if(browser)await browser.close()}
r.ended_at=new Date().toISOString()
fs.writeFileSync(path.join(out,'public-share-readback.json'),JSON.stringify(r,null,2)+'\n')
console.log(JSON.stringify(r,null,2))
