import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {pathToFileURL} from 'node:url'
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const canonical=x=>Array.isArray(x)?`[${x.map(canonical).join(',')}]`:x!==null&&typeof x==='object'?`{${Object.keys(x).sort().map(k=>`${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}`:JSON.stringify(x)
export const digest=x=>sha(canonical(x))
export function validateRenderInput(candidate,manifest){
 const title=typeof candidate.title==='string'?candidate.title.normalize('NFC'):''
 const selection=candidate.selection,allowed=new Set(manifest.allowedSymbols.map(x=>x.symbol))
 if(!title.trim()||title.length>200||/[\p{Cc}\p{Cf}]/u.test(title)||!Array.isArray(selection)||!selection.length||selection.length>allowed.size||new Set(selection).size!==selection.length)throw Error('INVALID_RENDER_INPUT')
 if(selection.some(x=>!allowed.has(x)))throw Error('EVIDENCE_MISSING')
 return {title,selection}
}
export async function renderFrozenCard({candidate,manifest,inputsRoot,outputDir,playwrightPath,fontsRoot,inputFence}){
 const input=validateRenderInput(candidate,manifest)
 if(fs.existsSync(outputDir)&&fs.readdirSync(outputDir).length)throw Error('OUTPUT_EXISTS')
 const pinned=rel=>{const b=fs.readFileSync(path.join(inputsRoot,rel)),p=manifest.files.find(x=>x.path===rel);if(!p||b.length!==p.bytes||sha(b)!==p.sha256)throw Error('SOURCE_SHA_MISMATCH');return b}
 const template=pinned('下週族群風向/EP64-下週族群風向.html')
 const data=pinned('下週族群風向/card-data.json'),cardData=JSON.parse(data)
 if(cardData.q1_research_issuance?.state!=='CASH'||cardData.q1_research_issuance?.verified_empty!==true)throw Error('UNSUPPORTED_Q1_STATE')
 const pins=manifest.rendererPins
 if(!pins||pins.templateSha256!==sha(template)||pins.cardDataSha256!==sha(data)||pins.fonts?.length!==5)throw Error('RENDERER_PINS_REQUIRED')
 if(pins.rendererSha256!==sha(fs.readFileSync(import.meta.filename)))throw Error('RENDERER_CODE_SHA_MISMATCH')
 if(!inputFence||inputFence.candidateId!==candidate.id||inputFence.titleSha256!==sha(Buffer.from(input.title))||digest(inputFence.selection)!==digest(input.selection)||inputFence.rendererPinsSha256!==digest(pins))throw Error('RENDER_INPUT_FENCE_MISMATCH')
 const playwrightVersion=JSON.parse(fs.readFileSync(path.join(path.dirname(playwrightPath),'package.json'))).version
 if(playwrightVersion!==pins.playwrightVersion)throw Error('PLAYWRIGHT_VERSION_MISMATCH')
 let html=template.toString('utf8')
 for(const pin of pins.fonts){
  if(!/^[A-Za-z0-9_-]+\.ttf$/.test(pin.file))throw Error('UNSAFE_FONT')
  const fontFile=path.join(fontsRoot,pin.file)
  if(fs.lstatSync(fontFile).isSymbolicLink())throw Error('UNSAFE_FONT')
  const font=fs.readFileSync(fontFile)
  if(sha(font)!==pin.sha256)throw Error('FONT_SHA_MISMATCH')
  const escaped=pin.file.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  html=html.replace(new RegExp("url\\('file:[^']*/"+escaped+"'\\)",'g'),`url('data:font/ttf;base64,${font.toString('base64')}')`)
 }
 if(/<\s*(script|iframe|link|object|embed|base)\b|https?:\/\/|file:|\son[a-z]+\s*=/i.test(html))throw Error('UNSAFE_TEMPLATE')
 const {chromium}=await import(pathToFileURL(playwrightPath).href)
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
 let projection,original,thumb
 try{
  const context=await browser.newContext({viewport:{width:1080,height:1080},deviceScaleFactor:1})
  await context.route('**/*',r=>r.abort())
  const page=await context.newPage();await page.setContent(html,{waitUntil:'load'})
  projection=await page.evaluate(async({title,selection})=>{
   const families=['Noto Sans TC','Noto Serif TC','Gloock','PlexMono','PlexMonoB']
   await Promise.all(families.map(f=>document.fonts.load(`16px "${f}"`)))
   await document.fonts.ready
   if(families.some(f=>!document.fonts.check(`16px "${f}"`)||!Array.from(document.fonts).some(x=>x.family.replace(/['"]/g,'')===f&&x.status==='loaded')))throw Error('FONT_LOAD_FAILED')
   const card=document.querySelector('[data-role="quadrants"]');if(!card)throw Error('CARD_ROLE_MISSING')
   const rows=Array.from(card.querySelectorAll('[data-stock-code]')).map(x=>({code:x.dataset.stockCode,name:x.querySelector('.q-name').textContent,price:x.querySelector('.q-price').textContent}))
   const dates={asOf:card.querySelector('.pg').textContent,prediction:card.querySelector('.register-note').textContent}
   document.querySelectorAll('.card').forEach(x=>{if(x!==card)x.remove()})
   card.querySelectorAll('[data-stock-code]').forEach(x=>{if(!selection.includes(x.dataset.stockCode))x.remove()})
   const actual=Array.from(card.querySelectorAll('[data-stock-code]')).map(x=>({code:x.dataset.stockCode,name:x.querySelector('.q-name').textContent,price:x.querySelector('.q-price').textContent}))
   if(actual.length!==selection.length||selection.some(x=>!actual.some(a=>a.code===x))||actual.some(a=>JSON.stringify(a)!==JSON.stringify(rows.find(r=>r.code===a.code))))throw Error('ROW_PROJECTION_MISMATCH')
   card.querySelectorAll('.quad').forEach(q=>{if(q.dataset.quadrant!=='1'&&!q.querySelector('[data-stock-code]')){const p=document.createElement('p');p.textContent='本人練習移除；非研究零檔';p.style.cssText='font-size:21px;color:#B9AE9C;margin-top:20px';q.append(p)}})
   const q1=card.querySelector('[data-quadrant="1"]');q1.querySelector('h3').textContent='本週研究不選股'
   q1.querySelector('.quad-label').lastChild.textContent='① 研究主線 CASH'
   const cash=document.createElement('p');cash.textContent='CASH · 原研究零檔';cash.style.cssText='font-size:25px;font-weight:900;margin-top:18px;color:#C9A24B';q1.append(cash)
   card.querySelector('.inner-title').textContent=`本人練習名單 · ${selection.length} 檔`
   const note=card.querySelector('.register-note'),exercise=document.createElement('p');exercise.className='exercise-title';exercise.textContent=title;exercise.style.cssText='font-size:23px;line-height:1.4;color:#B9AE9C;overflow-wrap:anywhere;margin-top:8px';note.after(exercise)
   if(exercise.scrollHeight>96)throw Error('LAYOUT_OVERFLOW_TITLE')
   card.querySelectorAll('.q-price').forEach(p=>p.style.cssText+=';font-family:"Noto Sans TC";font-size:34px;font-weight:900;-webkit-text-stroke:.4px currentColor')
   card.querySelector('.brand').textContent='EP64 歷史沙盒 · 未核准'
   const foot=card.querySelector('.foot');foot.textContent='本人編輯練習；原資料及正式名單未改。';foot.style.color='#B9AE9C'
   document.body.style.cssText='margin:0;padding:0;display:block;width:1080px;background:#151515';card.style.cssText='margin:0;position:relative;left:0;top:0'
   if(card.querySelector('.pg').textContent!==dates.asOf||note.textContent!==dates.prediction)throw Error('DATE_PROJECTION_MISMATCH')
   if(card.querySelector('.quad-list').getBoundingClientRect().bottom>foot.getBoundingClientRect().top-12)throw Error('LAYOUT_OVERFLOW_CARD')
   return {dates,rows:actual,title,selection,fontsLoaded:families,cash:'CASH · 原研究零檔',cashHeading:q1.querySelector('h3').textContent,cashLabel:q1.querySelector('.quad-label').textContent,originalSourceRows:rows}
  },input)
  const el=page.locator('[data-role="quadrants"]'),box=await el.boundingBox()
  if(!box||box.width!==1080||box.height!==1080)throw Error('CARD_DIMENSIONS')
  original=await el.screenshot({animations:'disabled'})
  await page.setViewportSize({width:240,height:240})
  await page.setContent('<html><body style="margin:0"><img style="width:240px;height:240px" src="data:image/png;base64,'+original.toString('base64')+'"></body></html>')
  await page.locator('img').evaluate(el=>el.decode())
  thumb=await page.screenshot({clip:{x:0,y:0,width:240,height:240},animations:'disabled'})
 }finally{await browser.close()}
 fs.mkdirSync(outputDir,{recursive:true,mode:0o700})
 const write=(f,b)=>fs.writeFileSync(path.join(outputDir,f),b,{flag:'wx',mode:0o600})
 write('original.png',original);write('thumb.png',thumb)
 const result={inputFence,playwrightVersion,rendererSha256:pins.rendererSha256,sourceTemplateSha256:sha(template),sourceCardDataSha256:sha(data),fontsSha256:digest(pins.fonts),projection,originalSha256:sha(original),thumbSha256:sha(thumb),thumbDerivedFromSha256:sha(original),width:1080,thumbnailWidth:240,visualReview:'REVIEW_REQUIRED'}
 write('projection.json',JSON.stringify(result,null,2)+'\n')
 return result
}
