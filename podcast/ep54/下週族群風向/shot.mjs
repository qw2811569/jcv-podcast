#!/usr/bin/env node
// EP54 fixed core4. Formal output requires immutable finalized scanner provenance.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { chromium } from 'playwright'
import { GENERIC_QA_FN, evaluateGeneric } from '../../tools/lib/card-qa-base.mjs'
import { bothMarketsAdvancingSharePct } from '../../tools/lib/hybrid-quadrant-selection.mjs'
import { buildAuthority, jsonBytes, verifyPromotedAuthority } from './build-authority.mjs'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const EP_DIR = path.dirname(DIR)
const PODCAST_DIR = path.dirname(EP_DIR)
const WORKSPACE = path.resolve(PODCAST_DIR, '../../..')
const args = process.argv.slice(2)
const preview = args.length === 1 && args[0] === '--preview-confirmed'
if (!(preview || args.length === 0)) throw new Error('Usage: node shot.mjs [--preview-confirmed]')
const formal = preview ? null : buildAuthority(EP_DIR)
const OUT = preview ? path.join(WORKSPACE, '.tmp/ep54-three-card-completion/confirmed-preview') : fs.mkdtempSync(path.join(DIR, '.shot-stage-'))
const ensure = (ok, message) => { if (!ok) throw new Error(message) }
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const dateStamp = (value) => `${value}(${new Date(`${value}T00:00:00Z`).toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' })})`
const sourceNames = ['definition-lock.json', 'verdicts.computed.json', 'scoring-population.json', 'market-pack.json', 'research-mainline-shadow-issuance.json']
const sourceHashes = Object.fromEntries(sourceNames.map((name) => [name, sha(path.join(EP_DIR, name))]))
const [lock, verdicts, scoring, market, issuance] = sourceNames.map((name) => read(path.join(EP_DIR, name)))
const asOf = market.as_of
const issuedAt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
ensure(issuance.episode === 'ep54' && issuance.status === 'FROZEN' && issuance.evidence_as_of === asOf, 'EP54 Q1 frozen issuance/date mismatch')
ensure(issuance.calls.length === 1 && issuance.calls[0].kind === 'STOCK' && issuance.calls[0].stock_id === '3017', 'EP54 frozen research STOCK changed; review required')
ensure(asOf === '2026-09-11' && scoring.reveal_date === asOf && lock.evaluation_window.end === asOf, 'EP54 reveal dates mismatch')
ensure(verdicts.episode === 'ep54' && scoring.episode === 'EP54', 'EP54 source episode mismatch')
ensure(verdicts.parent_population === lock.scoring_population.source_published_snapshot.path, 'reveal population source mismatch')
ensure(verdicts.source_contracts === lock.scoring_population.source_contract_snapshot.path, 'reveal contract source mismatch')
for (const ref of [lock.scoring_population.source_published_snapshot, lock.scoring_population.source_contract_snapshot]) {
  ensure(sha(path.join(PODCAST_DIR, ref.path)) === ref.sha256, `${ref.path} frozen bytes mismatch`)
}
ensure(verdicts.data_pending === 0, 'reveal has pending data')
ensure(verdicts.results.length === scoring.items.length && scoring.items.length === lock.scoring_population.codes.length, 'reveal population count mismatch')
const results = new Map(verdicts.results.map((row) => [row.code, row]))
ensure(results.size === verdicts.results.length, 'duplicate verdict code')
const items = scoring.items.map((item, index) => {
  const stock = item.stock.match(/^(\d{4})\s+(.+)$/)
  ensure(stock, `invalid stock field ${item.stock}`)
  const [, code, name] = stock
  const result = results.get(code)
  ensure(code === lock.scoring_population.codes[index] && result?.name === name, `${code} population/order mismatch`)
  ensure(result.verdict === item.verdict && result.profile === item.effective_profile && result.issuance_profile === item.contract_profile, `${code} frozen verdict/profile mismatch`)
  ensure(result.post_result_ruling === null && item.post_result_ruling === null, `${code} unexpected post-result ruling`)
  ensure(isDeepStrictEqual(result.metric_values, item.metric_values), `${code} metric values mismatch`)
  ensure(Math.abs(result.individual_return_pct - item.published_return_pct) <= 0.000051, `${code} displayed return mismatch`)
  ensure(['monday_open_to_friday_close_total_return', 'previous_close_to_friday_close_total_return'].includes(result.return_basis), `${code} unsupported return clock`)
  return { code, name, slot: item.slot, verdict: item.verdict, return_pct: result.individual_return_pct, excess_pct_points: item.excess_pp, return_basis: result.return_basis }
})
const counts = Object.fromEntries(['大中', '中', '失準', '平手'].map((label) => [label, items.filter((item) => item.verdict === label).length]))
ensure(isDeepStrictEqual(counts, scoring.expected_strip) && isDeepStrictEqual(counts, verdicts.strip), 'reveal strip mismatch')
const hitCount = counts.大中 + counts.中
const rate = Math.round(hitCount / (hitCount + counts.失準) * 1000) / 10
ensure(rate === scoring.hit_rate_pct && rate === verdicts.hit_rate_pct, 'reveal hit rate mismatch')
const advanceShare = bothMarketsAdvancingSharePct(market, { episode: 54, asOf })
const kicker = `兩市僅 ${Math.round(advanceShare)}% 個股上漲之後`
const nextStart = issuance.execution.entry_date
const nextEndDate = new Date(`${nextStart}T00:00:00Z`)
nextEndDate.setUTCDate(nextEndDate.getUTCDate() + 4)
const nextEnd = nextEndDate.toISOString().slice(0, 10)
const verdictClasses = { 大中: 'big', 中: 'hit', 失準: 'miss', 平手: 'tbd' }
const rows = items.map((item) => {
  // Q1's Monday-open return cannot be paired with the previous-close excess metric.
  const detail = item.return_basis === 'monday_open_to_friday_close_total_return'
    ? '週一開盤至週五收盤'
    : `${item.excess_pct_points >= 0 ? '領先' : '落後'}大盤 ${Math.abs(item.excess_pct_points).toFixed(1)} 個百分點`
  return `<tr data-call-count="1" data-stock-code="${item.code}" data-verdict="${verdictClasses[item.verdict]}"><td>${escape(item.name)} ${item.code}<span class="mini">${escape(item.slot)}</span></td><td class="actual">${item.return_pct >= 0 ? '漲' : '跌'} ${Math.abs(item.return_pct).toFixed(1)}%<span class="mini">${detail}</span></td><td class="verdict"><span class="pill p-${verdictClasses[item.verdict]}">${item.verdict}</span></td></tr>`
}).join('\n')
const top = (page) => `<div class="top"><span class="brand">韭菜之聲 EP.54 · 下週族群表態</span><span class="pg">截至 ${dateStamp(asOf)} · ${page}/4</span></div>`
let html = `<!doctype html>
<html lang="zh-Hant" data-delivery-state="internal-confirmed-preview" data-issued-at="${issuedAt}" data-release-ready="false">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>EP54 下週族群表態 · 已確認內容預覽</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700;900&family=Noto+Sans+TC:wght@500;700;900&display=swap');
@font-face{font-family:'Gloock';src:url('file:///Users/chenkuichen/.claude/skills/canvas-design/canvas-fonts/Gloock-Regular.ttf')}
@font-face{font-family:'PlexMono';src:url('file:///Users/chenkuichen/.claude/skills/canvas-design/canvas-fonts/IBMPlexMono-Regular.ttf')}
@font-face{font-family:'PlexMonoB';src:url('file:///Users/chenkuichen/.claude/skills/canvas-design/canvas-fonts/IBMPlexMono-Bold.ttf')}
:root{--cream:#F4EEE1;--ink:#23201B;--orange:#F0501C;--micro:#A99A86;--gloss:#6F665B;--line:#D8CDBA;--grey:#8C8478}
*{margin:0;padding:0;box-sizing:border-box}html,body{min-width:1080px;background:var(--line)}body{font-family:'Noto Sans TC',sans-serif;padding:40px;display:flex;flex-wrap:wrap;gap:40px}
.card{width:1080px;height:1080px;overflow:hidden;position:relative;background:var(--cream);color:var(--ink)}.layer{height:100%;padding:64px 76px;position:relative;display:flex;flex-direction:column}
.top{height:30px;flex:none;display:flex;justify-content:space-between;align-items:baseline;gap:18px;position:relative;z-index:4;font-size:20px;font-weight:700;color:var(--gloss);letter-spacing:1.5px;white-space:nowrap}.top .brand{font-weight:900;color:var(--ink)}.top .pg{font-family:'PlexMonoB',monospace;font-size:20px;color:var(--orange);letter-spacing:.5px}
.wm{position:absolute;z-index:0;right:-4px;bottom:36px;font-family:'Noto Serif TC','Songti TC',serif;font-size:205px;font-weight:900;letter-spacing:16px;color:rgba(35,32,27,.045);pointer-events:none;white-space:nowrap}
.foot{height:50px;flex:none;margin-top:auto;padding-top:15px;border-top:1px solid rgba(169,154,134,.55);display:flex;justify-content:space-between;align-items:flex-start;gap:14px;position:relative;z-index:4;font-family:'PlexMono',monospace;font-size:18px;color:var(--micro);letter-spacing:.3px;white-space:nowrap}
.cover-body{position:relative;z-index:2;flex:1}.cover-kicker{margin-top:108px;font-size:34px;font-weight:900;letter-spacing:5px;color:var(--orange)}.cover-title{margin-top:22px;font-family:'Noto Serif TC','Songti TC',serif;font-size:140px;font-weight:900;line-height:1.1;letter-spacing:4px;color:var(--ink)}.cover-week{margin-top:27px;font-size:31px;font-weight:900;letter-spacing:2px;color:var(--gloss)}.cover-week .range{color:var(--orange)}.cover-sub{margin-top:37px;font-family:'Noto Serif TC','Songti TC',serif;font-size:43px;font-weight:700;line-height:1.52;letter-spacing:3px;color:#3A352D}.o{color:var(--orange)}
.inner-title{position:relative;z-index:2;margin-top:18px;font-family:'Noto Serif TC','Songti TC',serif;font-size:48px;font-weight:900;line-height:1.22;letter-spacing:8px}
.score{position:relative;z-index:2;display:flex;gap:24px;align-items:baseline;margin-top:20px}.score-item{display:flex;gap:7px;align-items:baseline;white-space:nowrap}.score-item .n{font-family:'Gloock',serif;font-size:48px;line-height:1}.score-item .n.big{color:var(--orange)}.score-item .n.miss{color:var(--grey)}.score-item .t{font-size:20px;font-weight:900;color:var(--gloss)}.strip-note{font-family:'Gloock',serif;font-size:27px;color:var(--orange)}
.open-table{position:relative;z-index:2;width:100%;border-collapse:collapse;margin-top:16px;table-layout:fixed}.open-table col:nth-child(1){width:38%}.open-table col:nth-child(2){width:48%}.open-table col:nth-child(3){width:14%}.open-table th{padding:0 5px 9px;border-bottom:2px solid var(--line);font-size:20px;font-weight:700;color:var(--gloss);text-align:left}.open-table th:last-child{text-align:right}.open-table td{padding:12px 5px;border-bottom:1px solid var(--line);vertical-align:middle;font-size:25px;font-weight:700;line-height:1.2}.open-table td.actual{font-weight:900}.open-table td.verdict{text-align:right}.mini{display:block;margin-top:4px;font-size:20px;font-weight:500;color:var(--gloss)}.code{font-size:23px}.pill{display:inline-block;min-width:76px;padding:5px 10px;border-radius:18px;text-align:center;font-size:22px;font-weight:900;letter-spacing:.5px}.p-big{background:var(--orange);color:var(--cream)}.p-hit{border:2px solid var(--orange);color:var(--orange)}.p-miss{background:var(--grey);color:var(--cream)}.p-keep{border:2px solid var(--line);color:var(--gloss)}
.clock-note{position:relative;z-index:2;margin-top:17px;font-size:17px;line-height:1.65;font-weight:500;color:var(--gloss)}
</style></head><body data-subject="macro">
<section class="card" data-role="cover"><div class="layer">${top(1)}<div class="cover-body"><div class="cover-kicker">${kicker}</div><h1 class="cover-title">下週<br>誰先表態？</h1><div class="cover-week">下週＝<span class="range">${dateStamp(nextStart)}–${dateStamp(nextEnd)}</span></div><p class="cover-sub">前次 ${items.length} 檔，逐一開獎；<br><span class="o">${hitCount} 中</span>，${counts.失準} 檔失準。</p></div><div class="wm">表態</div><div class="foot"><span>觀念分享 · 非投資建議</span><span>看籌碼方向，不是買進排序</span></div></div></section>
<section class="card" data-role="opening"><div class="layer">${top(2)}<h2 class="inner-title">${escape(scoring.call_episode)} 四象限卡 · ${items.length}檔<span class="o">開獎</span></h2><div class="score">${Object.entries(counts).map(([label, count]) => `<div class="score-item"><span class="n ${verdictClasses[label]}" data-score="${label}">${count}</span><span class="t">${label}</span></div>`).join('')}<div class="strip-note">${hitCount} 中／${items.length} 檔</div></div><table class="open-table"><colgroup><col><col><col></colgroup><thead><tr><th>前次觀點</th><th>本週實際</th><th>判定</th></tr></thead><tbody>${rows}</tbody></table><div class="clock-note">五檔：${dateStamp(lock.price_window.start_expected)} 收盤 → ${dateStamp(asOf)} 收盤</div><div class="wm">開獎</div><div class="foot"><span>漲跌幅已納入除權息</span><span>避開／觀望判斷逐筆結算</span></div></div></section>
</body></html>`

if (formal) {
  const signed = (value, digits = 1) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(digits)}`
  const lots = (value) => `${value >= 0 ? '+' : '−'}${Math.round(Math.abs(value)).toLocaleString('en-US')}`
  const countBand = formal.counts.map((count, index) => `${['①', '②', '③', '④'][index]} ${count}`).join(' · ')
  const matrixRows = formal.selected.map((stock) => `<tr data-stock-code="${stock.stock_id}" data-scored="false"><td>${escape(stock.name)} ${stock.stock_id}<span class="sub">${escape(stock.industry)}・${escape(stock.market)}</span></td><td style="color:${stock.foreign_lots > 0 ? 'var(--orange)' : 'var(--gloss)'}">${lots(stock.foreign_lots)}</td><td style="color:${stock.trust_lots > 0 ? 'var(--orange)' : 'var(--gloss)'}">${lots(stock.trust_lots)}</td><td style="color:${stock.adjusted_return_pct > 0 ? 'var(--orange)' : 'var(--gloss)'}">${signed(stock.adjusted_return_pct)}%</td><td class="nature">${({ 1: '① 埋伏股', 2: '② 已發動', 3: '③ 雙賣風險', 4: '④ 法人分歧' })[stock.quadrant]}</td></tr>`).join('')
  const quadrantMeta = [
    ['① 埋伏股', '值得埋伏', ''],
    ['② 法人買＋價已噴', '已發動 · 追高別上', 'gold'],
    ['③ 外資投信雙賣＋股價貼近大盤', '雙賣，流出要避', 'grey'],
    ['④ 外資投信對做／背離', '看戲別當佈局', 'brown'],
  ]
  const quadrants = quadrantMeta.map(([label, title, css], index) => {
    const stocks = formal.selected.filter((stock) => stock.quadrant === index + 1)
    const stockRows = stocks.map((stock) => `<div class="q-stock" data-stock-code="${stock.stock_id}" data-source-status="${escape(stock.status)}"><div class="q-head"><span><span class="q-name">${escape(stock.name)}</span> <span class="q-code">${stock.stock_id}</span><span class="q-tag">${escape(stock.status)}</span></span><span class="q-price" style="color:${stock.adjusted_return_pct >= 0 ? 'var(--orange)' : '#B9AE9C'}">${signed(stock.adjusted_return_pct)}%</span></div></div>`).join('')
    const researchNote = index === 0 ? '<div class="q-disclosure">毛利率改善，股價本週回落。<br>2026-09-16(Wed)論壇看公司展望。</div>' : ''
    const disclosure = index === 3 && stocks.length ? `<div class="q-disclosure">${escape(formal.disclosure.card_copy)}</div>` : ''
    return `<article class="quad ${css}" data-quadrant="${index + 1}"><div class="quad-label"><span class="dot"></span>${label}</div><h3>${title}</h3>${stockRows}${researchNote}${disclosure}</article>`
  }).join('')
  html = html.replace('data-delivery-state="internal-confirmed-preview"', 'data-carousel-variant="core4" data-delivery-state="rendered-awaiting-independent-review"')
    .replace('data-release-ready="false"', 'data-release-ready="false"')
    .replace('EP54 下週族群表態 · 已確認內容預覽', 'EP54 下週族群表態')
    .replace(`<p class="cover-sub">前次 ${items.length} 檔，逐一開獎；<br><span class="o">${hitCount} 中</span>，${counts.失準} 檔失準。</p>`, `<p class="cover-sub">下週 ${formal.selected.length} 檔，<span class="o">埋伏 ${formal.counts[0]} 檔</span>；<br>其餘 ${formal.selected.length - formal.counts[0]} 檔看發動與風險。</p>`)
    .replace('看籌碼方向，不是買進排序', '四象限看位置，不是買進排序')
    .replace('<div class="clock-note">', '<div class="clock-note strip-note">')
    .replace('</style>', `
.clock-note{font-family:'Noto Sans TC',sans-serif}.dark{background:var(--ink);color:var(--cream)}.dark .top .brand,.dark .inner-title{color:var(--cream)}.dark .wm{color:rgba(244,238,225,.05)}.inner-note{position:relative;z-index:2;margin-top:12px;font-size:20px;line-height:1.5;color:var(--gloss)}
.matrix{position:relative;z-index:2;width:100%;border-collapse:collapse;margin-top:26px;table-layout:fixed}.matrix col:nth-child(1){width:28%}.matrix col:nth-child(2),.matrix col:nth-child(3){width:17%}.matrix col:nth-child(4){width:16%}.matrix col:nth-child(5){width:22%}.matrix th{padding:0 4px 14px;border-bottom:2px solid var(--line);font-size:20px;color:var(--gloss);text-align:right}.matrix td{padding:24px 4px;border-bottom:1px solid var(--line);font-size:23px;font-weight:900;text-align:right}.matrix td:first-child,.matrix th:first-child{text-align:left}.matrix .sub{display:block;margin-top:6px;font-size:18px;font-weight:500;color:var(--gloss)}.matrix .nature{font-size:18px;line-height:1.3}
.dark .inner-title{font-size:46px;letter-spacing:7px}.register-note{position:relative;z-index:2;margin-top:12px;font-family:'PlexMono',monospace;font-size:20px;line-height:1.4;color:#B9AE9C}.quad-list{position:relative;z-index:2;margin-top:30px;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:280px 280px;gap:26px 28px}.quad{height:280px;padding-left:18px;border-left:4px solid var(--orange)}.quad.gold{border-left-color:#C9A24B}.quad.grey{border-left-color:#B7AE9F}.quad.brown{border-left-color:#8C4A3B}.quad-label{display:flex;align-items:center;gap:8px;font-family:'PlexMonoB',monospace;font-size:15px;color:#B9AE9C;letter-spacing:.2px}.dot{width:10px;height:10px;flex:none;background:var(--orange)}.gold .dot{background:#C9A24B}.grey .dot{background:#B7AE9F}.brown .dot{background:#8C4A3B}.quad h3{margin-top:12px;font-family:'Noto Serif TC',serif;font-size:27px;line-height:1.3;letter-spacing:2px}.q-stock{padding:18px 0 13px;border-bottom:1px solid rgba(216,205,186,.2)}.q-stock:last-of-type{border-bottom:0}.q-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}.q-name{font-family:'Noto Serif TC',serif;font-size:28px;font-weight:900;white-space:nowrap}.q-code{font-family:'PlexMono',monospace;font-size:13px;color:#B9AE9C}.q-price{font-family:'Gloock',serif;font-size:27px;white-space:nowrap;color:var(--cream)}.q-tag{display:inline-block;margin-left:6px;padding:2px 7px;border:1.5px solid #C9A24B;border-radius:12px;font-size:12px;font-weight:900;color:#C9A24B;white-space:nowrap}.q-disclosure{margin-top:14px;font-size:15px;font-weight:700;line-height:1.4;color:#B9AE9C}.dark .foot{border-top-color:rgba(216,205,186,.25)}
</style>`)
    .replace('</body>', `<section class="card" data-role="matrix" data-retrospective="true"><div class="layer">${top(3)}<h2 class="inner-title">下週 <span class="o">${formal.selected.length} 檔</span>｜本週籌碼</h2><p class="inner-note">${formal.counts.map((count, index) => `${['①', '②', '③', '④'][index]} ${count} 檔`).join('・')}｜以下為已發生資料<br>籌碼：2026-09-07(Mon)–2026-09-11(Fri)<br>週報酬：2026-09-04(Fri)收盤–2026-09-11(Fri)收盤</p><table class="matrix"><colgroup><col><col><col><col><col></colgroup><thead><tr><th>代表股</th><th>外資</th><th>投信</th><th>週報酬</th><th>位置</th></tr></thead><tbody>${matrixRows}</tbody></table><div class="wm">籌碼</div><div class="foot"><span>上市／上櫃普通股 · 單位：張</span><span>${countBand}</span></div></div></section><section class="card dark" data-role="quadrants"><div class="layer">${top(4)}<h2 class="inner-title">埋伏格 <span class="o">${formal.counts[0]} 檔</span></h2><p class="register-note">觀察週 ${dateStamp(nextStart)}–${dateStamp(nextEnd)}｜EP56 逐檔開獎。<br>格內百分比為本週已發生報酬。</p><div class="quad-list" id="quadrant-ranking">${quadrants}</div><div class="wm">表態</div><div class="foot"><span>觀念分享 · 非投資建議</span><span>四象限看位置，不是買進排序</span></div></div></section></body>`)
  html = html.replace('<div class="foot"><span>觀念分享 · 非投資建議</span><span>四象限看位置，不是買進排序</span></div></div></section></body>', `<div class="foot"><span>下週 ${formal.selected.length} 檔 · 四象限觀察</span><span>觀念分享 · 非投資建議</span></div></div></section></body>`)
  // Keep the canonical issuance extractor's date anchors; the script only fills these dates.
  html = html.replace(`<p class="register-note">觀察週 ${dateStamp(nextStart)}–${dateStamp(nextEnd)}｜EP56 逐檔開獎。<br>格內百分比為本週已發生報酬。</p>`, `<p class="register-note">觀察週 <span data-date="${nextStart}"></span>–<span data-date="${nextEnd}"></span>｜EP56 逐檔開獎。<br>格內百分比為本週已發生報酬。</p>`)
    .replace('</body>', `<script>document.querySelectorAll('[data-date]').forEach((node)=>{const day=node.dataset.date;const weekday=new Date(day+'T00:00:00Z').toLocaleDateString('en',{weekday:'short',timeZone:'UTC'});node.textContent=day+'('+weekday+')';});</script></body>`)
}

fs.mkdirSync(OUT, { recursive: true })
const htmlPath = path.join(OUT, formal ? 'EP54-下週族群風向.html' : 'EP54-下週族群表態-confirmed-preview.html')
fs.writeFileSync(htmlPath, html)
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 })
  await page.goto(`file://${htmlPath}`, { waitUntil: 'networkidle' })
  await page.evaluate(async () => {
    for (const font of ['900 140px "Noto Serif TC"', '900 48px "Noto Serif TC"', '700 43px "Noto Serif TC"', '900 34px "Noto Sans TC"', '500 20px "Noto Sans TC"', '48px Gloock', '20px PlexMonoB', '18px PlexMono']) await document.fonts.load(font)
    await document.fonts.ready
  })
  const generic = await page.evaluate(GENERIC_QA_FN)
  const errors = evaluateGeneric(generic, { expectSize: 1080, checkBalance: false })
  const actual = await page.evaluate(() => ({
    roles: [...document.querySelectorAll('.card')].map((card) => card.dataset.role),
    scores: Object.fromEntries([...document.querySelectorAll('[data-score]')].map((el) => [el.dataset.score, Number(el.textContent)])),
    rows: [...document.querySelectorAll('[data-call-count]')].map((el) => ({ code: el.dataset.stockCode, count: Number(el.dataset.callCount), verdict: el.dataset.verdict })),
    revealDetails: [...document.querySelectorAll('[data-call-count] .actual .mini')].map(el => el.textContent),
    coverTitle: document.querySelector('h1').innerText.replace(/\s/g, ''),
    bodyText: document.body.innerText,
  }))
  if (!isDeepStrictEqual(actual.scores, counts)) errors.push('rendered strip differs from canonical scoring')
  if (!isDeepStrictEqual(actual.rows, items.map((item) => ({ code: item.code, count: 1, verdict: verdictClasses[item.verdict] })))) errors.push('rendered reveal rows differ from frozen population')
  if (actual.revealDetails.length !== 5 || actual.revealDetails.some(text => text.includes('週一開盤'))) errors.push('EP54 prior five-call clock mislabeled')
  if (actual.coverTitle !== '下週誰先表態？') errors.push('fixed cover headline changed')
  if (/(?:已公開|錄後改尺|原尺：|新尺：|候選池|shadow|NO SIGNAL|(?<!平)手)/u.test(actual.bodyText)) errors.push('public copy contains a forbidden process/publication claim')
  if (formal) {
    const rendered = await page.evaluate(() => ({ roles: [...document.querySelectorAll('.card')].map((el) => el.dataset.role), matrix: [...document.querySelectorAll('[data-role="matrix"] [data-stock-code]')].map((el) => el.dataset.stockCode), ranking: [...document.querySelectorAll('.q-stock')].map((el) => el.dataset.stockCode), q1: document.querySelector('[data-quadrant="1"]').querySelectorAll('.q-stock,.q-cash,.q-empty').length }))
    if (!isDeepStrictEqual(rendered.roles, ['cover', 'opening', 'matrix', 'quadrants'])) errors.push('fixed core4 role order mismatch')
    if (!isDeepStrictEqual(rendered.matrix, formal.selected.map((row) => row.stock_id)) || !isDeepStrictEqual(rendered.ranking, rendered.matrix)) errors.push('rendered formal roster differs from canonical')
    if (rendered.q1 !== formal.counts[0]) errors.push('frozen Q1 research count differs')
  }
  const receipt = { status: errors.length ? 'FAIL' : formal ? 'RENDERED_PENDING_MUTUAL_REVIEW' : 'CONFIRMED_PREVIEW_ONLY', release_ready: false, generated_at: new Date().toISOString(), source_hashes: formal?.sourceHashes ?? sourceHashes, source_publication_proof: scoring.publication_proof_level, market_as_of: asOf, market_advancing_share_pct: advanceShare, counts, hit_rate_pct: rate, rows: items, generic, actual, errors, blockers: formal ? [] : ['No finalized Q2-Q4 roster supplied to preview; preview is not a release.'] }
  fs.writeFileSync(path.join(OUT, formal ? 'render-qa.json' : 'confirmed-preview-qa.json'), JSON.stringify(receipt, null, 2) + '\n')
  ensure(errors.length === 0, `Preview QA failed: ${errors.join(' | ')}`)
  const names = formal ? ['EP54-下週族群風向-01-封面.png', 'EP54-下週族群風向-02-上週開獎.png', 'EP54-下週族群風向-03-籌碼矩陣.png', 'EP54-下週族群風向-04-排行.png'] : ['EP54-下週族群表態-01-封面-preview.png', 'EP54-下週族群表態-02-上週開獎-preview.png']
  for (const [index, name] of names.entries()) {
    await page.evaluate((activeIndex) => {
      document.body.style.padding = '0'; document.body.style.display = 'block'
      document.querySelectorAll('.card').forEach((card, i) => { card.style.display = i === activeIndex ? 'block' : 'none' })
      window.scrollTo(0, 0)
    }, index)
    await page.screenshot({ path: path.join(OUT, name), clip: { x: 0, y: 0, width: 1080, height: 1080 } })
    await page.evaluate(() => { document.body.style.zoom = String(240 / 1080) })
    await page.screenshot({ path: path.join(OUT, name.replace('.png', '-240.png')), clip: { x: 0, y: 0, width: 240, height: 240 } })
    await page.evaluate(() => { document.body.style.zoom = '1' })
  }
  for (const [name, expected] of Object.entries(sourceHashes)) ensure(sha(path.join(EP_DIR, name)) === expected, `source changed during render: ${name}`)
  if (formal) {
    for (const [name, expected] of Object.entries(formal.sourceHashes)) {
      if (['frozen-calls.json', 'forecast-contracts.json', 'research-mainline-shadow-policy-v1.json'].includes(name)) continue
      ensure(sha(path.join(EP_DIR, name)) === expected, `formal source changed during render: ${name}`)
    }
    fs.writeFileSync(path.join(OUT, 'card-data.json'), jsonBytes(formal.cardData))
    fs.writeFileSync(path.join(OUT, 'frozen-calls.json'), jsonBytes(formal.frozen))
    fs.writeFileSync(path.join(OUT, 'forecast-contracts.json'), jsonBytes(formal.contracts))
    const lines = ['# EP54｜下週誰先表態？', '', '獲利率改善，股價卻跟著 AI 股回落。下週先看奇鋐的公司展望，能不能支持這個落差。', '', '奇鋐3017：研究主線提名。第二季營收年增65.98%，毛利率從24.41%升到32.57%；本週股價跌5.60%，法人仍是淨賣超。2026-09-16(Wed)15:40論壇是下個檢查點，展望若明確轉弱，就要修正看法。', '', '第二格本週空缺。第三格順達、原相，外資投信同步賣超；第四格玉晶光、穩懋，兩大法人方向分歧。這四檔是風險觀察，與研究提名用途不同。', '', '上週五檔完整開獎：全新、順達、和桐、昇達科、邁科。原來的追高警示、避開與觀望判斷逐筆對照，五筆判斷中；這不是五筆買進獲利。', '復盤價格窗：2026-09-04(Fri)收盤至2026-09-11(Fri)收盤，已計入除權息。', '', `下週觀察窗：${dateStamp(nextStart)}–${dateStamp(nextEnd)}。奇鋐以週一開盤至週五收盤追蹤，其餘四檔依原方向與固定窗口開獎。EP56全數復盤。`, '', '本週籌碼為2026-09-07(Mon)至2026-09-11(Fri)外資、投信加總；卡面週報酬為2026-09-04(Fri)收盤至2026-09-11(Fri)收盤，均為已發生資料。', '', '內容為觀念分享，非投資建議。', '', '#韭菜之聲 #EP54 #台股 #下週誰先表態 #每週復盤']
    fs.writeFileSync(path.join(OUT, 'caption.md'), lines.join('\n') + '\n')
    const canonicalFiles = [path.basename(htmlPath), 'card-data.json', 'caption.md', 'render-qa.json', ...names]
    const records = [...canonicalFiles.map((name) => ({ source: path.join(OUT, name), target: path.join(DIR, name) })), ...['frozen-calls.json', 'forecast-contracts.json'].map((name) => ({ source: path.join(OUT, name), target: path.join(EP_DIR, name) }))]
    const previous = new Map(records.map(({ target }) => [target, fs.existsSync(target) ? fs.readFileSync(target) : null]))
    try {
      for (const { source, target } of records) fs.renameSync(source, target)
      verifyPromotedAuthority(EP_DIR)
    } catch (error) {
      for (const [target, bytes] of previous) {
        if (bytes !== null) fs.writeFileSync(target, bytes)
        else if (fs.existsSync(target)) fs.unlinkSync(target)
      }
      throw error
    }
    const reviewDir = '/Users/chenkuichen/app/test/.tmp/ep54-cards-urgent/stock-review'
    fs.mkdirSync(reviewDir, { recursive: true })
    for (const name of names) fs.renameSync(path.join(OUT, name.replace('.png', '-240.png')), path.join(reviewDir, name.replace('.png', '-240.png')))
  }
  console.log(JSON.stringify({ status: formal ? 'RENDERED_PENDING_MUTUAL_REVIEW' : 'CONFIRMED_PREVIEW_ONLY', release_ready: false, rendered: names.map((name) => path.join(formal ? DIR : OUT, name)), counts, hit_rate_pct: rate, source_hashes: formal?.sourceHashes ?? sourceHashes }, null, 2))
} finally {
  await browser?.close()
  if (formal && fs.existsSync(OUT)) fs.rmSync(OUT, { recursive: true, force: true })
}
