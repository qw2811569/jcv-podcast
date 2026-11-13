import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../../../..')
const scanPath = path.join(root, '.tmp/codex30b/scan-output/biaotai-scan.json')
const scan = JSON.parse(fs.readFileSync(scanPath))
if (scan.metadata.week_end !== '2026-10-30(Fri)' || scan.metadata.price_start !== '2026-10-22(Thu)' || scan.validation.official_date_gate !== 'PASS') throw Error('scan date gate')
const folder = path.join(here, '下週族群風向')
fs.mkdirSync(folder, { recursive: true })
const sample = fs.readFileSync(path.join(root, 'podcast/ep62/下週族群風向/EP62-下週族群風向.html'), 'utf8')
const css = sample.match(/<style>([\s\S]*?)<\/style>/)?.[1]
if (!css) throw Error('core4 family CSS missing')
const fmt = n => `${n < 0 ? '−' : '+'}${Math.abs(Math.round(n)).toLocaleString('en-US')}`
const pct = n => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(1)}%`
const esc = v => String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const header = n => `<div class="top"><span class="brand">韭菜之聲 EP.68 · 下週族群表態</span><span class="pg">截至 2026-10-30(Fri) · ${n}/4</span></div>`
const frame = (n, role, body, dark=false, wm='表態') => `<section class="card${dark?' dark':''}" data-role="${role}"><div class="layer">${header(n)}${body}<div class="wm">${wm}</div><div class="foot"></div></div></section>`
const outcome = [
  {code:'6902',name:'GOGOLOOK',quadrant:2,price:'166→160',return:'−3.61%',verdict:'中'},
  {code:'1714',name:'和桐',quadrant:3,price:'18.30→17.85',return:'−2.46%',verdict:'中'},
  {code:'6139',name:'亞翔',quadrant:3,price:'640→665',return:'+3.91%',verdict:'失準'},
  {code:'2439',name:'美律',quadrant:4,price:'79.40→79.30',return:'−0.13%',verdict:'中'},
  {code:'3227',name:'原相',quadrant:4,price:'183→183',return:'0.00%',verdict:'中'},
]
const roster = [
  ...scan.expressed_ranking.map(x=>({...x,quadrant:2})),
  ...scan.flow_out_ranking.map(x=>({...x,quadrant:3})),
  ...scan.divergence_ranking.map(x=>({...x,quadrant:4})),
]
// Q1 belongs to the separate frozen research issuance. The scanner's main_ranking is not a public Q1.
const cover = frame(1,'cover',`<div class="cover-body"><div class="cover-title">下週<br>誰先表態？</div><div class="cover-date">2026-11-02(Mon)–2026-11-06(Fri)</div><div style="margin-top:50px;font:700 34px 'Noto Sans TC';color:var(--orange)">現金 → 台光電 → 組裝 → 電源 → 載板</div></div>`,false)
const rows = outcome.map(x=>`<tr><td><strong>${x.name} ${x.code}</strong><br><small>${{2:'追高別上',3:'流出要避',4:'看戲別當佈局'}[x.quadrant]}</small></td><td><strong>${x.return}</strong><br><small>${x.price}</small></td><td class="verdict">${x.verdict}</td></tr>`).join('')
const reveal = frame(2,'reveal',`<h2 class="inner-title">上週 <span class="o">5 檔</span>開獎</h2><p class="inner-note">2026-10-22(Thu) → 2026-10-29(Thu)</p><div class="score"><div class="score-item"><b>4</b> 中</div><div class="score-item"><b>1</b> 失準</div><div class="score-item"><b>80%</b></div></div><table class="open-table"><colgroup><col><col><col></colgroup><thead><tr><th>上週名單</th><th>收盤變化</th><th>判定</th></tr></thead><tbody>${rows}</tbody></table>`,false,'開獎')
const matrixRows = roster.map(x=>`<tr data-stock-code="${x.stock_id}"><td>${esc(x.name)} ${x.stock_id}</td><td>${fmt(x.foreign_lots)}</td><td>${fmt(x.trust_lots)}</td><td>${pct(x.adjusted_return_pct)}</td><td>0${x.quadrant}</td></tr>`).join('')
const matrix = frame(3,'matrix',`<h2 class="inner-title">下週 <span class="o">3 檔</span>｜本週籌碼</h2><p class="inner-note">2026-10-27(Tue)–2026-10-30(Fri)　價：2026-10-22(Thu)→2026-10-30(Fri)</p><table class="matrix"><colgroup><col style="width:30%"><col style="width:17%"><col style="width:17%"><col style="width:18%"><col style="width:18%"></colgroup><thead><tr><th>代表股</th><th>外資</th><th>投信</th><th>週報酬</th><th>位置</th></tr></thead><tbody>${matrixRows}</tbody></table>`,false,'籌碼')
const titles = {1:['① 埋伏股',''],2:['② 已發動','追高別上'],3:['③ 雙賣','流出要避'],4:['④ 法人分歧','看戲別當佈局']}
const quadrants = [1,2,3,4].map(q=>{const a=roster.filter(x=>x.quadrant===q);return `<article class="quad ${q===2?'gold':q===3?'grey':q===4?'brown':''}" data-quadrant="${q}"><div class="quad-label"><span class="dot"></span>${titles[q][0]}</div><h3>${titles[q][1]}</h3>${a.map(x=>`<div class="q-stock" data-stock-code="${x.stock_id}"><div class="q-head"><span><span class="q-name">${esc(x.name)}</span> <span class="q-code">${x.stock_id}</span></span><span class="q-price">${pct(x.adjusted_return_pct)}</span></div></div>`).join('')}</article>`}).join('')
const ranking = frame(4,'quadrants',`<h2 class="inner-title">下週 <span class="o">3 檔</span></h2><p class="register-note">2026-11-02(Mon)–2026-11-06(Fri)</p><div class="quad-list" id="quadrant-ranking">${quadrants}</div>`,true)
const cards = [cover,reveal,matrix,ranking]
const scoped = `
.cover-title{font-size:118px;line-height:1.08;margin-top:160px}.cover-date{font-size:27px;margin-top:28px;color:var(--gloss)}
.inner-note{margin-top:14px;font-size:22px}.score{gap:70px}.score-item{font-size:25px}.score-item b{font-size:46px;color:var(--orange)}
.open-table{margin-top:30px}.open-table th{font-size:21px}.open-table td{padding:18px 6px;font-size:25px}.open-table td small{font-size:16px;color:var(--gloss)}.open-table .verdict{font-size:25px;color:var(--orange);text-align:center}
.matrix{margin-top:30px}.matrix th{font-size:21px}.matrix td{font-size:25px;padding:24px 5px}.matrix td:last-child{color:var(--orange)}
.quad-list{margin-top:30px}.quad h3{min-height:42px}.q-stock{margin-top:18px}.q-price{font-size:25px}
`
const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>EP68 下週族群表態｜審稿候選</title><style>${css}${scoped}</style></head><body>${cards.join('')}</body></html>`
const htmlPath = path.join(folder,'EP68-下週族群風向.html')
fs.writeFileSync(htmlPath,html)
const browser = await chromium.launch({headless:true})
const files=[]
try {
  const page=await browser.newPage({viewport:{width:1200,height:1200},deviceScaleFactor:1})
  await page.goto(`file://${htmlPath}`,{waitUntil:'networkidle'})
  await page.evaluate(()=>document.fonts.ready)
  const names=['01-封面','02-上週開獎','03-籌碼矩陣','04-排行']
  for(let i=0;i<4;i++){
    const card=page.locator('section.card').nth(i)
    const overflow=await card.evaluate(el=>{const p=el.getBoundingClientRect();return [...el.querySelectorAll('*')].filter(x=>{if(x.classList.contains('wm'))return false;const r=x.getBoundingClientRect();return r.right>p.right+1||r.bottom>p.bottom+1}).map(x=>x.className||x.tagName).slice(0,8)})
    if(overflow.length)throw Error(`card ${i+1} overflow: ${overflow.join(',')}`)
    const name=`EP68-下週族群風向-${names[i]}`
    const f=path.join(folder,`${name}.png`),t=path.join(folder,`${name}-240.png`)
    await card.screenshot({path:f})
    await card.evaluate(el=>{el.style.transform='scale(0.2222222222)';el.style.transformOrigin='top left'})
    await card.screenshot({path:t})
    await card.evaluate(el=>{el.style.transform='';el.style.transformOrigin=''})
    for(const p of [f,t])files.push({path:path.relative(here,p),bytes:fs.statSync(p).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')})
  }
  await page.close()
}finally{await browser.close()}
const cardData={episode:'EP68',status:'REVIEW_CANDIDATE',official_date_gate:scan.validation.official_date_gate,selected_prefix_preflight_gate:scan.validation.selected_prefix_preflight_gate,scan_sha256:crypto.createHash('sha256').update(fs.readFileSync(scanPath)).digest('hex'),window:{flows:['2026-10-27','2026-10-30'],price:['2026-10-22','2026-10-30']},prior_reveal:{window:['2026-10-22','2026-10-29'],items:outcome,score:{hit:4,miss:1,rate_pct:80,method:'EP62 profile thresholds applied to r3 S12 raw close changes; formal total-return settlement remains pending'}},roster,editorial_order:['現金','台光電','組裝','電源','載板'],files}
fs.writeFileSync(path.join(folder,'card-data.json'),JSON.stringify(cardData,null,2)+'\n')
console.log(JSON.stringify({cards:4,png:files.length,preflight:cardData.selected_prefix_preflight_gate}))
