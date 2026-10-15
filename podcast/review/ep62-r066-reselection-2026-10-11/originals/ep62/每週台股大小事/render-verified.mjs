// Series-local screenshot correction: load the existing HTML through file:// so local font faces resolve.
// Run after the standard review render; scope is EP62 weekly_taiwan_watch only.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {playwrightLaunchOptions} from '../../tools/lib/episode-artifacts.mjs';
const series=path.dirname(fileURLToPath(import.meta.url));
const dir=path.resolve(series,'../../data/card-jobs/ep62/codex-watch-round2');
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const html=fs.readFileSync(path.join(series,'EP62-每週台股大小事.html'),'utf8');
const browser=await chromium.launch(playwrightLaunchOptions(chromium));
const rows=[];
try {
 for (let i=1;i<=4;i++) {
  const page=await browser.newPage({viewport:{width:1200,height:1200},deviceScaleFactor:1});
  const css='.card{display:none!important;margin-top:0!important}.card:nth-of-type('+i+'){display:flex!important}';
  await page.goto(pathToFileURL(path.join(series,'EP62-每週台股大小事.html')).href,{waitUntil:'networkidle'});
  await page.addStyleTag({content:css});
  await page.evaluate(()=>document.fonts.ready);
  const measurement=await page.locator('.card').nth(i-1).evaluate(card=>{
   const box=card.getBoundingClientRect();
   const overflow=[...card.querySelectorAll('h1,.fact,.watch-box,.watch,.detail,.detail-text,.foot')].flatMap(n=>{
    const b=n.getBoundingClientRect();return b.left<box.left-1||b.right>box.right+1||b.bottom>box.bottom+1||b.top<box.top-1||(n.matches('.detail,.watch-box')&&(n.scrollHeight>n.clientHeight+2||n.scrollWidth>n.clientWidth+2))?[n.className||n.tagName]:[];
   });
   const lineCount=n=>n?Math.round(n.getBoundingClientRect().height/parseFloat(getComputedStyle(n).lineHeight)):null;
   const usedFonts=[...new Set([...card.querySelectorAll('*')].filter(n=>n.textContent.trim()).map(n=>getComputedStyle(n).fontFamily.split(',')[0].replaceAll('"','').replaceAll("'",'')))];
   const faces=[...document.fonts].map(f=>({family:f.family.replaceAll('"','').replaceAll("'",''),status:f.status}));
   const dates=[...card.innerText.matchAll(/(\d{4}-\d{2}-\d{2})\((Sun|Mon|Tue|Wed|Thu|Fri|Sat)\)/g)].map(m=>({label:m[0],ok:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(m[1]+'T12:00:00Z').getUTCDay()]===m[2]}));
   return {width:box.width,height:box.height,headline:card.querySelector('h1').innerText,headlineLines:lineCount(card.querySelector('h1')),watchLines:lineCount(card.querySelector('.watch')),watchFont:card.querySelector('.watch')?getComputedStyle(card.querySelector('.watch')).fontSize:null,overflow,usedFonts,faces,dates,bg:getComputedStyle(card).backgroundColor};
  });
  assert.equal(measurement.width,1080);assert.equal(measurement.height,1080);
  assert.equal(measurement.overflow.length,0);
  assert(measurement.dates.every(d=>d.ok));
  assert(measurement.usedFonts.every(f=>measurement.faces.some(face=>face.family===f&&face.status==='loaded')));
  if(i>1){assert(measurement.headlineLines<=2);assert(measurement.watchLines<=2);}
  assert.equal(measurement.bg,i===4?'rgb(35, 32, 27)':'rgb(244, 238, 225)');
  const file=fs.readdirSync(series).find(f=>f.endsWith('.png')&&f.includes('-0'+i+'-'));
  await page.locator('.card').nth(i-1).screenshot({path:path.join(series,file),animations:'disabled'});
  const data='data:image/png;base64,'+fs.readFileSync(path.join(series,file)).toString('base64');
  const png=await page.evaluate(async url=>{const img=new Image();img.src=url;await img.decode();const c=document.createElement('canvas');c.width=c.height=240;const ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,240,240);return c.toDataURL('image/png').split(',')[1]},data);
  const thumbnail=file.replace('.png','-240.png');
  fs.writeFileSync(path.join(dir,thumbnail),Buffer.from(png,'base64'));
  rows.push({file,sha256:sha(path.join(series,file)),thumbnail,thumbnail_sha256:sha(path.join(dir,thumbnail)),measurement});
  await page.close();
 }
}finally{await browser.close();}
fs.writeFileSync(path.join(dir,'native-readback.json'),JSON.stringify({scope:'weekly_taiwan_watch only; not aggregate QA/release',reviewer:'Codex',status:'PASS',checked_at:new Date().toISOString(),html_sha256:sha(path.join(series,'EP62-每週台股大小事.html')),cards:rows},null,2)+'\n');
console.log('PASS: 4 cards; 1080 bounds, real used font faces loaded, calculated weekdays, light/light/light/dark; headlines <=2 lines and watch conditions <=2 lines; 4 fresh 240px thumbnails.');
