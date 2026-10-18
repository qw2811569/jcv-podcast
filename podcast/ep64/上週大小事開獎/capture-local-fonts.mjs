import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {playwrightLaunchOptions} from '../../tools/lib/episode-artifacts.mjs';
const dir=path.dirname(fileURLToPath(import.meta.url));
const series=path.basename(dir);
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const htmlPath=path.join(dir,`EP64-${series}.html`);
const reference=fs.readFileSync(path.resolve(dir,'../../ep62',series,`EP62-${series}.html`),'utf8');
const html=fs.readFileSync(htmlPath,'utf8');
if(reference.match(/<style>([\s\S]*?)<\/style>/)[1]!==html.match(/<style>([\s\S]*?)<\/style>/)[1])throw Error('EP62 CSS mismatch');
const data=JSON.parse(fs.readFileSync(path.join(dir,'card-data.json'),'utf8'));
const browser=await chromium.launch(playwrightLaunchOptions(chromium));
const rows=[];
try{
 for(const card of [data.cover,...data.cards]){
  const page=await browser.newPage({viewport:{width:1200,height:1200},deviceScaleFactor:1});
  await page.goto(pathToFileURL(htmlPath).href,{waitUntil:'networkidle'});
  await page.addStyleTag({content:`.card{display:none!important;margin-top:0!important}.card:nth-of-type(${card.index}){display:flex!important}`});
  await page.evaluate(()=>document.fonts.ready);
  const loc=page.locator('.card').nth(card.index-1);
  const qa=await loc.evaluate(el=>{
   const r=el.getBoundingClientRect();
   const sel=['.top','.series-row','.clock','h1','.fact','.watch-box','.detail-grid','.detail','.detail-text','.foot','.cover-question'];
   const overflow=sel.flatMap(s=>[...el.querySelectorAll(s)].flatMap(n=>{const b=n.getBoundingClientRect();return b.left<r.left-1||b.right>r.right+1||b.bottom>r.bottom+1||b.top<r.top-1||(['.detail','.watch-box'].includes(s)&&(n.scrollWidth>n.clientWidth+2||n.scrollHeight>n.clientHeight+2))?[s]:[]}));
   return {width:r.width,height:r.height,overflow,headline:el.querySelector('h1').innerText,text:el.innerText,bg:getComputedStyle(el).backgroundColor,fonts:[...document.fonts].map(f=>({family:f.family,status:f.status})),elements:sel.map(s=>{const n=el.querySelector(s);if(!n)return null;const b=n.getBoundingClientRect(),c=getComputedStyle(n);return {selector:s,x:b.x-r.x,y:b.y-r.y,width:b.width,height:b.height,font:c.fontFamily,fontSize:c.fontSize}})};
  });
  if(qa.width!==1080||qa.height!==1080||qa.overflow.length)throw Error(`${series} ${card.index} overflow ${JSON.stringify(qa)}`);
  const role=card.role;const fn=`EP64-${series}-${String(card.index).padStart(2,'0')}-${role}.png`;
  const file=path.join(dir,fn);await loc.screenshot({path:file,animations:'disabled'});
  fs.mkdirSync(path.join(dir,'240'),{recursive:true});
  const small=await page.evaluate(async src=>{const im=new Image();im.src=src;await im.decode();const c=document.createElement('canvas');c.width=c.height=240;const ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(im,0,0,240,240);return c.toDataURL().split(',')[1]},'data:image/png;base64,'+fs.readFileSync(file).toString('base64'));
  const thumb=path.join(dir,'240',fn);fs.writeFileSync(thumb,Buffer.from(small,'base64'));
  rows.push({file,sha256:sha(file),thumbnail:thumb,thumbnail_sha256:sha(thumb),qa});await page.close();
 }
}finally{await browser.close();}
fs.writeFileSync(path.join(dir,'render-qa.json'),JSON.stringify({status:'PASS',cssExactEP62:true,htmlSha256:sha(htmlPath),cards:rows},null,2)+'\n');
console.log('PASS 4 PNG + 4 thumbnails; EP62 exact CSS, 1080 bounds, no overflow');
