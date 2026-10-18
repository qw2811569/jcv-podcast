import test from 'node:test'
import assert from 'node:assert/strict'
import { deriveReviewedEvaluation } from './ep64-reviewed-evaluation.mjs'
// Synthetic bounded shape; no review workspace or live acceptance required.
const fixture = {"episode":"EP64","dates":{"drafted_at":"2026-10-16T13:47:57.671Z","price_start":"2026-10-08","actual_start":"2026-10-12","as_of":"2026-10-16","selection_slot_date":"2026-10-16","prediction_start":"2026-10-19","prediction_end":"2026-10-23","prediction_sessions":["2026-10-19","2026-10-20","2026-10-21","2026-10-22","2026-10-23"],"prediction_calendar_note":"觀察窗 5 個交易日（FIRST_TRADING_DAY_OPEN／LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE，官方 TWSE 休市表 ep64/research-mainline-trading-calendar-2026-10-16.json）；週內無休市","issued_at":null},"generated_from":{"verdicts.computed.json":"b81ef04522e300c8050a2d4ccb816fbbb559b45248ce079a5cd94bd74fd1e1a9","scoring-population.json":"d2e7c30faf2793d364e4a8b3da3c93fb54f946825aeb5182aced5e98d3992275","research-mainline-shadow-issuance.json":"274f3f134008f32db5940ef84dba8e55cb44656b199645af3d64f7bf11a48f24","ep62/published-calls.json":"f4778140c83959c2d701b28253a228a9e85903ee15175f4b6f8b836dbf6478fd","ep64/reviewed-qualitative/original-card.json":"4389427e1bdff6653d95dbc549b8fe7398a71684a301099e8d1773a746df435d","ep64/reviewed-qualitative/ep62-owner-confirm.md":"66b057d5381ac1c29844b6f84b6d8aaedb4f3205f30aed51c794b09b5939b58e","ep64/reviewed-qualitative/public-posts.json":"1373f3bdc2588c2f54814bf7778710485c09f390cb36a9aa67981dba1af2759a","ep64/reviewed-qualitative/twse-attention-20261015.raw":"420ababcbdde000fa57427a48ec011f388b9b32473fc9727c86e28eb7f980eee","ep64/reviewed-qualitative/nstock-attention-20261016.raw":"afe3e4e8bb0fd6026f66a19be0135dc650ed631fa9352a1fd9c216f03fc203f7","ep64/reviewed-qualitative/sources/03.jpg":"97545d365c3a83f7999212b561db7e896c7135e14e054161a128fdb54ae6d472","ep64/reviewed-qualitative/sources/04.jpg":"5a22c4006b0bb9c2eea32cbaf3098f516af80ec770bf6b9b8f0ec198f04167cc"},"reviewed_presentation":{"schema_version":"friday-reviewed-qualitative-v1","original_card_ref":"ep64/reviewed-qualitative/original-card.json","publication":{"source_episode":"EP62","published_at":"2026-10-13T01:04:23+08:00","post_url":"https://www.instagram.com/p/DeZuj6fIyn1/","disposition":"not_scored_late_publication"},"evidence_refs":{"owner":"ep64/reviewed-qualitative/ep62-owner-confirm.md","ig_posts":"ep64/reviewed-qualitative/public-posts.json","public_card3":"ep64/reviewed-qualitative/sources/03.jpg","public_card4":"ep64/reviewed-qualitative/sources/04.jpg","official":"ep64/reviewed-qualitative/twse-attention-20261015.raw","news":"ep64/reviewed-qualitative/nstock-attention-20261016.raw"},"attention":{"code":"6278","event_date":"2026-10-15","news_date":"2026-10-16","kind":"twse_attention"},"roster_codes":["6278","8210","3131","6526","8112"],"evaluation_disposition":{"schema_version":"ep64-reviewed-evaluation-v1","mode":"disclosure_only","evaluation_eligible":false}},"q1_research_issuance":{"lane":"research_mainline","state":"CASH","verified_empty":true,"issuance_ref":{"path":"ep64/research-mainline-shadow-issuance.json","sha256":"274f3f134008f32db5940ef84dba8e55cb44656b199645af3d64f7bf11a48f24"},"research_mainline_status":"FROZEN_CASH","release_blocker":null,"note":"正式 research-mainline issuance（index 已登記、FROZEN）為單筆 CASH：本週研究主線不選股。Q1 空格來自正式發行，不回退 scanner main_ranking。"},"ranking":[{"code":"6278","name":"台表科"},{"code":"8210","name":"勤誠"},{"code":"3131","name":"弘塑"},{"code":"6526","name":"達發"},{"code":"8112","name":"至上"}],"score":{"source_episode":"EP62","items":[{"call_id":"EP62-6672"},{"call_id":"EP62-4979"},{"call_id":"EP62-6488"},{"call_id":"EP62-4763"},{"call_id":"EP62-4915"}]},"q4_disclosure":{"requirement":"required","record_source":{"quadrant":4,"join_key":"call_id","before_episode":"EP64","published_calls":["ep38/published-calls.json","ep40/published-calls.json","ep42/published-calls.json","ep44/published-calls.json","ep46/published-calls.json","ep48/published-calls.json","ep50/published-calls.json","ep52/published-calls.json","ep54/published-calls.json","ep56/published-calls.json","ep58/published-calls.json","ep60/published-calls.json","ep62/published-calls.json"],"verdicts":["ep38/verdicts.computed.json","ep42/verdicts.computed.json","ep44/verdicts.computed.json","ep46/verdicts.computed.json","ep48/verdicts.computed.json","ep50/verdicts.computed.json","ep52/verdicts.computed.json","ep54/verdicts.computed.json","ep56/verdicts.computed.json","ep58/verdicts.computed.json","ep60/verdicts.computed.json","ep62/verdicts.computed.json","ep64/verdicts.computed.json"]},"historical_record":{"published_count":26,"opened_count":26,"pending_count":0,"tie_count":3,"hit_count":16,"miss_count":7,"effective_denominator":23},"opened_pairs":[{"episode":"EP38","calls":[{"call_id":"EP38-1303","stock_id":"1303","name":"南亞","excess_pp":-13.1921,"verdict":"大中","verdict_file":"ep38/verdicts.computed.json"},{"call_id":"EP38-2618","stock_id":"2618","name":"長榮航","excess_pp":-3.6017,"verdict":"中","verdict_file":"ep38/verdicts.computed.json"}]},{"episode":"EP40","calls":[{"call_id":"EP40-2880","stock_id":"2880","name":"華南金","excess_pp":8.5332,"verdict":"失準","verdict_file":"ep42/verdicts.computed.json"},{"call_id":"EP40-2892","stock_id":"2892","name":"第一金","excess_pp":8.3051,"verdict":"失準","verdict_file":"ep42/verdicts.computed.json"}]},{"episode":"EP42","calls":[{"call_id":"EP42-2330","stock_id":"2330","name":"台積電","excess_pp":-4.8675,"verdict":"中","verdict_file":"ep44/verdicts.computed.json"},{"call_id":"EP42-1303","stock_id":"1303","name":"南亞","excess_pp":15.2689,"verdict":"失準","verdict_file":"ep44/verdicts.computed.json"}]},{"episode":"EP44","calls":[{"call_id":"EP44-5434","stock_id":"5434","name":"崇越","excess_pp":0.7581,"verdict":"中","verdict_file":"ep46/verdicts.computed.json"},{"call_id":"EP44-4551","stock_id":"4551","name":"智伸科","excess_pp":-6.9343,"verdict":"中","verdict_file":"ep46/verdicts.computed.json"}]},{"episode":"EP46","calls":[{"call_id":"EP46-3583","stock_id":"3583","name":"辛耘","excess_pp":0.2747,"verdict":"中","verdict_file":"ep48/verdicts.computed.json"},{"call_id":"EP46-6515","stock_id":"6515","name":"穎崴","excess_pp":-3.926,"verdict":"中","verdict_file":"ep48/verdicts.computed.json"}]},{"episode":"EP48","calls":[{"call_id":"EP48-2316","stock_id":"2316","name":"楠梓電","excess_pp":0.9947,"verdict":"中","verdict_file":"ep50/verdicts.computed.json"},{"call_id":"EP48-2428","stock_id":"2428","name":"興勤","excess_pp":3.2052,"verdict":"平手","verdict_file":"ep50/verdicts.computed.json"}]},{"episode":"EP50","calls":[{"call_id":"EP50-6515","stock_id":"6515","name":"穎崴","excess_pp":12.7135,"verdict":"失準","verdict_file":"ep52/verdicts.computed.json"},{"call_id":"EP50-5274","stock_id":"5274","name":"信驊","excess_pp":11.2857,"verdict":"失準","verdict_file":"ep52/verdicts.computed.json"}]},{"episode":"EP52","calls":[{"call_id":"EP52-3491","stock_id":"3491","name":"昇達科","excess_pp":-5.2066,"verdict":"中","verdict_file":"ep54/verdicts.computed.json"},{"call_id":"EP52-6831","stock_id":"6831","name":"邁科","excess_pp":-5.5075,"verdict":"中","verdict_file":"ep54/verdicts.computed.json"}]},{"episode":"EP54","calls":[{"call_id":"EP54-3406","stock_id":"3406","name":"玉晶光","excess_pp":-10.5861,"verdict":"中","verdict_file":"ep56/verdicts.computed.json"},{"call_id":"EP54-3105","stock_id":"3105","name":"穩懋","excess_pp":12.0015,"verdict":"失準","verdict_file":"ep56/verdicts.computed.json"}]},{"episode":"EP56","calls":[{"call_id":"EP56-2472","stock_id":"2472","name":"立隆電","excess_pp":-0.6384,"verdict":"中","verdict_file":"ep58/verdicts.computed.json"},{"call_id":"EP56-6274","stock_id":"6274","name":"台燿","excess_pp":7.3283,"verdict":"平手","verdict_file":"ep58/verdicts.computed.json"}]},{"episode":"EP58","calls":[{"call_id":"EP58-6669","stock_id":"6669","name":"緯穎","excess_pp":-2.3584,"verdict":"中","verdict_file":"ep60/verdicts.computed.json"},{"call_id":"EP58-4749","stock_id":"4749","name":"新應材","excess_pp":6.8897,"verdict":"平手","verdict_file":"ep60/verdicts.computed.json"}]},{"episode":"EP60","calls":[{"call_id":"EP60-6223","stock_id":"6223","name":"旺矽","excess_pp":3.2623,"verdict":"中","verdict_file":"ep62/verdicts.computed.json"},{"call_id":"EP60-6278","stock_id":"6278","name":"台表科","excess_pp":12.5574,"verdict":"失準","verdict_file":"ep62/verdicts.computed.json"}]},{"episode":"EP62","calls":[{"call_id":"EP62-4763","stock_id":"4763","name":"材料*-KY","excess_pp":6.6093,"verdict":"中","verdict_file":"ep64/verdicts.computed.json"},{"call_id":"EP62-4915","stock_id":"4915","name":"致伸","excess_pp":3.5178,"verdict":"中","verdict_file":"ep64/verdicts.computed.json"}]}],"publication_proof_note":"EP62 帳本延一週加入 EP62 卡④兩檔（ep64/verdicts.computed.json）。EP62 published-calls 的 published_at／published_urls 仍空，本筆不冒充平台逐筆查驗。","card_copy":"④ 歷史 26 筆：16 中、3 平手、7 失準。"}}
test('EP64 neutral issuance excludes all five late EP62 calls and mechanically removes two Q4 hits', () => {
 const value = deriveReviewedEvaluation(fixture)
 assert.deepEqual(value.current_issuance.formal_call_ids, [])
 assert.equal(value.historical_exclusion.call_ids.length,5)
 assert.deepEqual(value.q4_disclosure.historical_record,{published_count:24,opened_count:24,pending_count:0,tie_count:3,hit_count:14,miss_count:7,effective_denominator:21})
 assert.equal(fixture.q4_disclosure.historical_record.published_count,26)
})
for (const [name, mutate] of Object.entries({missing:c=>delete c.reviewed_presentation.evaluation_disposition,eligible:c=>c.reviewed_presentation.evaluation_disposition.evaluation_eligible=true,cash:c=>c.q1_research_issuance.state='STOCK',early:c=>c.reviewed_presentation.publication.published_at='2026-10-12T08:00:00+08:00',roster:c=>c.reviewed_presentation.roster_codes.reverse(),history:c=>c.q4_disclosure.opened_pairs.at(-1).calls[0].verdict='失準'})) test(`reject ${name}`,()=>{const c=structuredClone(fixture);mutate(c);assert.throws(()=>deriveReviewedEvaluation(c))})
test('producer mechanically emits empty contracts and calls with five neutral disclosures',async()=>{
 const {releaseFiles}=await import('../prepare-friday-release.mjs')
 const roster={episode:'EP64',calls:fixture.ranking.map(r=>({call_id:`EP64-${r.code}`,code:r.code,name:r.name,contract_profile:'hidden-direction'})),q1_research_issuance:{state:'CASH'}}
 const contracts={episode:'EP64',note:'DRAFT：尚未升格。原契約。',contracts:roster.calls}
 const {frozen,forecast}=releaseFiles(roster,contracts,'2026-10-17T12:00:00Z',deriveReviewedEvaluation(fixture))
 assert.deepEqual(frozen.calls,[]);assert.deepEqual(forecast.contracts,[]);assert.equal(frozen.disclosure.length,5)
 assert.ok(frozen.disclosure.every(row=>row.scored===false&&!Object.hasOwn(row,'contract_profile')))
 assert.equal(roster.calls.length,5);assert.equal(contracts.contracts.length,5)
 assert.throws(()=>releaseFiles({...roster,q1_research_issuance:{state:'STOCK'}},contracts,'now',deriveReviewedEvaluation(fixture)),/CASH/)
})
test('promotion normalization removes canonical refs absent from the signed draft without hiding other changes',async()=>{
 const {reviewedCardPromotionMatches}=await import('./ep64-reviewed-evaluation.mjs')
 const draft=structuredClone(fixture);draft.draft=true;draft.canonical_frozen_calls_sha256=null;draft.dates.issued_at=null
 const promoted=structuredClone(draft);promoted.draft=false;promoted.canonical_frozen_calls_sha256='a'.repeat(64);promoted.dates.issued_at='2026-10-17';promoted.generated_from['frozen-calls.json']='a'.repeat(64);promoted.generated_from['forecast-contracts.json']='b'.repeat(64)
 assert.equal(reviewedCardPromotionMatches(promoted,draft),true)
 promoted.ranking.reverse();assert.equal(reviewedCardPromotionMatches(promoted,draft),false)
})
test('rendered neutral observations are allowed only in matrix; unscored visible ranking ticker still rejects',async()=>{
 const {chromium}=await import('playwright');const {readReviewedEvaluationRoleText}=await import('./ep64-reviewed-evaluation.mjs')
 const browser=await chromium.launch();try{const page=await browser.newPage();const value=deriveReviewedEvaluation(fixture)
 const matrix='<section data-role="matrix">'+value.current_issuance.observation_codes.join(' ')+'</section>'
 await page.setContent(matrix+'<section data-role="ranking">四角色條件，下週檢查點</section>');assert.equal((await readReviewedEvaluationRoleText(page,value)).includes('6278'),false)
 await page.setContent(matrix+'<section data-role="ranking"><span>62</span><span>78</span> 續買</section>');await assert.rejects(readReviewedEvaluationRoleText(page,value),/outside neutral matrix/)
 }finally{await browser.close()}
})

for(const [label,mutate]of Object.entries({missing:c=>c.q4_disclosure.opened_pairs.shift(),duplicate:c=>c.q4_disclosure.opened_pairs.push(c.q4_disclosure.opened_pairs[0]),unknown:c=>c.q4_disclosure.opened_pairs[0].calls[0].verdict='UNKNOWN',mismatch:c=>c.q4_disclosure.historical_record.hit_count=15})) test(`Q4 row recomputation rejects ${label}`,()=>{const c=structuredClone(fixture);mutate(c);assert.throws(()=>deriveReviewedEvaluation(c))})
test('disclosure-only evaluation window is bound to the visible accepted range without inventing a scored observation label',async()=>{
 const {reviewedEvaluationWindow}=await import('./ep64-reviewed-evaluation.mjs');const range='2026-10-19(Mon)–2026-10-23(Fri)'
 assert.deepEqual(reviewedEvaluationWindow(fixture,range),{start:'2026-10-19',end:'2026-10-23',source:'reviewed disclosure-only accepted visible range'})
 assert.throws(()=>reviewedEvaluationWindow(fixture,'2026-10-20(Tue)–2026-10-23(Fri)'),/visible window/)
 assert.throws(()=>reviewedEvaluationWindow(fixture,'no visible dates'),/visible window/)
 assert.throws(()=>reviewedEvaluationWindow(fixture,range+'\n籌碼：2026-10-12(Mon)–2026-10-16(Fri)'),/visible window/)
 assert.throws(()=>reviewedEvaluationWindow(fixture,'2026-10-19(Tue)–2026-10-23(Fri)'),/visible window/)
})

// Owner ruling regression: past settlement and the next issuance are separate populations.
function formalFixture() {
 const card=structuredClone(fixture)
 card.reviewed_presentation.evaluation_disposition={schema_version:'ep64-reviewed-evaluation-v2',mode:'formal_scoring',evaluation_eligible:true}
 card.reviewed_presentation.publication.disposition='scored_per_owner'
 card.score.items.forEach((row,i)=>row.verdict=['失準','中','大中','中','中'][i])
 return card
}
test('owner ruling keeps five settled EP62 calls and both Q4 hits without a publication-time veto',()=>{
 const card=formalFixture(), value=deriveReviewedEvaluation(card)
 assert.deepEqual(value.settlement.call_ids,card.score.items.map(r=>r.call_id))
 assert.equal(value.settlement.hit_count,4);assert.equal(value.settlement.miss_count,1)
 assert.deepEqual(value.historical_exclusion.call_ids,[])
 assert.deepEqual(value.q4_disclosure,card.q4_disclosure)
 assert.deepEqual(value.current_issuance.formal_call_ids,card.ranking.map(r=>`EP64-${r.code}`))
 card.reviewed_presentation.publication.published_at='2026-10-17T01:04:23+08:00'
 assert.doesNotThrow(()=>deriveReviewedEvaluation(card))
})
test('owner ruling producer preserves the new authority roster and contracts while Q1 remains CASH',async()=>{
 const {releaseFiles}=await import('../prepare-friday-release.mjs')
 const card=formalFixture(), evaluation=deriveReviewedEvaluation(card)
 const roster={episode:'EP64',calls:card.ranking.map(r=>({call_id:`EP64-${r.code}`,code:r.code,name:r.name})),q1_research_issuance:{state:'CASH'}}
 const contracts={episode:'EP64',note:'DRAFT：尚未升格。原契約。',contracts:roster.calls}
 const before=structuredClone({roster,contracts})
 const out=releaseFiles(roster,contracts,'2026-10-18T02:00:00Z',evaluation)
 assert.deepEqual(out.frozen.calls,roster.calls);assert.deepEqual(out.forecast.contracts,contracts.contracts)
 assert.deepEqual({roster,contracts},before)
})

test('active reviewed disposition binds the latest append-only PREPARING without changing the predecessor',async()=>{
 const {selectReviewedEvaluationPreparing}=await import('./ep64-reviewed-evaluation.mjs')
 const old={stage:'PREPARING',outputs:{old:'a'}}, current={stage:'PREPARING',outputs:{current:'b'}}
 const receipts=[old,{stage:'FROZEN'},current,{stage:'PROMOTED'}],before=structuredClone(receipts)
 assert.equal(selectReviewedEvaluationPreparing(receipts),current)
 assert.deepEqual(receipts,before)
})
for (const [label,mutate] of Object.entries({
 wrong_verdict:c=>c.score.items[0].verdict='中',
 missing_settlement:c=>c.score.items.pop(),
 invented_stock:c=>c.ranking[0].code='9999',
 false_cash:c=>c.q1_research_issuance.state='STOCK',
 incomplete_disposition:c=>delete c.reviewed_presentation.evaluation_disposition.evaluation_eligible,
})) test(`formal owner settlement rejects ${label}`,()=>{
 const card=formalFixture();mutate(card);assert.throws(()=>deriveReviewedEvaluation(card))
})
test('formal rendered roles carry the authority roster and reject a visible extra ticker',async()=>{
 const {chromium}=await import('playwright')
 const {readReviewedEvaluationRoleText,reviewedEvaluationWindow}=await import('./ep64-reviewed-evaluation.mjs')
 const evaluation=deriveReviewedEvaluation(formalFixture()),browser=await chromium.launch()
 try {
  const page=await browser.newPage()
  const content='<section data-role="cover">下週＝2026-10-19(Mon)–2026-10-23(Fri)</section><section data-role="matrix">'+evaluation.current_issuance.observation_codes.join(' ')+'</section><section data-role="quadrants">觀察週 2026-10-19(Mon)–2026-10-23(Fri) '+evaluation.current_issuance.observation_codes.join(' ')+'</section>'
  await page.setContent(content)
  const text=await readReviewedEvaluationRoleText(page,evaluation)
  assert.equal(reviewedEvaluationWindow(formalFixture(),text).source,'reviewed formal accepted visible range')
  await page.setContent(content+'<section data-role="ranking">9999</section>')
  await assert.rejects(readReviewedEvaluationRoleText(page,evaluation),/formal roster differs/)
 } finally {await browser.close()}
})
test('formal renderer keeps the normal opening, matrix and quadrant contract without mutating the card',async()=>{
 const {renderFridayCarouselHtml}=await import('./friday-carousel-presentation.mjs')
 // A synthetic full presentation card, with no external or live data dependency.
 const card=formalFixture()
 const statuses=['新訊號','流出要避','流出要避','看戲別當佈局','看戲別當佈局']
 card.friday_carousel_variant='core4';card.draft=true;card.canonical_frozen_calls_sha256=null
 card.ranking.forEach((row,i)=>Object.assign(row,{quadrant:[2,3,3,4,4][i],market:'上市',industry:'合成產業',status:statuses[i],foreign_lots:i+1,trust_lots:i+2,adjusted_return_pct:i+3}))
 card.score.items.forEach((row,i)=>Object.assign(row,{stock:`${row.call_id.split('-')[1]} 合成${i}`,slot:'合成原判斷',published_return_pct:i+1,excess_pp:i-2,return_basis:'previous_close_to_friday_close_total_return'}))
 const {HYBRID_QUADRANT_SELECTION_CONTRACT}=await import('./hybrid-quadrant-selection.mjs')
 card.hybrid_selection_authority={contract_version:HYBRID_QUADRANT_SELECTION_CONTRACT,copy_bindings:{cover_kicker:{value:50},cover_non_q1_count:{value:5},cover_q1_count:{value:0}}}
 const options={revealWindows:{evaluation:{start:'2026-10-12',end:'2026-10-16'},price:{start:'2026-10-08',end:'2026-10-16'}}}
 const before=structuredClone(card),baseline=structuredClone(card);delete baseline.reviewed_presentation
 const html=renderFridayCarouselHtml(card,options)
 assert.equal(html,renderFridayCarouselHtml(baseline,options))
 assert.match(html,/class="pill p-big">大中/);assert.match(html,/class="pill p-miss">失準/)
 assert.equal((html.match(/class="q-stock"/g)??[]).length,5)
 assert.doesNotMatch(html,/本週不計分|qualitative-neutral/)
 assert.deepEqual(card,before)
 const {chromium}=await import('playwright')
 const {readReviewedEvaluationRoleText,reviewedEvaluationWindow}=await import('./ep64-reviewed-evaluation.mjs')
 const browser=await chromium.launch()
 try {
  const page=await browser.newPage();await page.setContent(html)
  const text=await readReviewedEvaluationRoleText(page,deriveReviewedEvaluation(card))
  assert.match(text,/籌碼：2026-10-12\(Mon\)–2026-10-16\(Fri\)/)
  assert.deepEqual(reviewedEvaluationWindow(card,text),{start:'2026-10-19',end:'2026-10-23',source:'reviewed formal accepted visible range'})
 } finally {await browser.close()}
})

test('formal window accepts the normal rendered historical matrix alongside both future roles',async()=>{
 const {chromium}=await import('playwright')
 const {readReviewedEvaluationRoleText,reviewedEvaluationWindow}=await import('./ep64-reviewed-evaluation.mjs')
 const card=formalFixture(),evaluation=deriveReviewedEvaluation(card),browser=await chromium.launch()
 try {
  const page=await browser.newPage()
  const future='2026-10-19(Mon)–2026-10-23(Fri)'
  const cover=`<section data-role="cover">下週＝<span>${future}</span></section>`
  const matrix='<section data-role="matrix">籌碼：2026-10-12(Mon)–2026-10-16(Fri)<br>週報酬：2026-10-08(Thu)–2026-10-16(Fri)<br>'+evaluation.current_issuance.observation_codes.join(' ')+'</section>'
  const quadrants=`<section data-role="quadrants">觀察週 ${future}</section>`
  const html=cover+matrix+quadrants
  const read=async source=>{await page.setContent(source);return reviewedEvaluationWindow(card,await readReviewedEvaluationRoleText(page,evaluation))}
  assert.deepEqual(await read(html),{start:'2026-10-19',end:'2026-10-23',source:'reviewed formal accepted visible range'})
  for(const [label,source] of Object.entries({
   wrong_date:html.replaceAll(future,'2026-10-20(Tue)–2026-10-23(Fri)'),
   wrong_weekday:html.replaceAll('(Mon)–2026-10-23','(Tue)–2026-10-23'),
   inconsistent:html.replace(future,'2026-10-20(Tue)–2026-10-23(Fri)'),
   history_date:html.replace('籌碼：2026-10-12(Mon)','籌碼：2026-10-13(Tue)'),
   history_weekday:html.replace('籌碼：2026-10-12(Mon)','籌碼：2026-10-12(Tue)'),
   unknown_window:html+`<p>${future}</p>`,
   duplicate:html+`<p>下週＝${future}</p>`,
   wrong_role:html.replace('data-role="cover"','data-role="ranking"'),
   swapped_roles:html.replace('data-role="cover"','data-role="quadrants"').replace('data-role="quadrants">觀察週','data-role="cover">觀察週'),
   wrong_label:html.replace('下週＝','上週＝'),
   missing:matrix+quadrants,
   hidden:html.replace(`<span>${future}</span>`,`<span style="display:none">${future}</span>`),
   transparent:html.replace(`<span>${future}</span>`,`<span style="opacity:0">${future}</span>`),
   paint:html+'<canvas width="50" height="50"></canvas>',
  })) await assert.rejects(read(source),undefined,label)
 } finally {await browser.close()}
})
