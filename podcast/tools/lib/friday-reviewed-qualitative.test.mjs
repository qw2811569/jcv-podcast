import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { chromium } from 'playwright'
import { playwrightLaunchOptions } from './episode-artifacts.mjs'
import { installCardFontResourceTracker, readCardFontIntegrity } from './card-font-integrity.mjs'
import { renderFridayCarouselHtml } from './friday-carousel-presentation.mjs'
import { QUALITATIVE_SCHEMA, validateFridayQualitative, verifyFridayQualitativeSources } from './friday-reviewed-qualitative.mjs'
import { deriveReviewedEvaluation } from './ep64-reviewed-evaluation.mjs'
import { HYBRID_QUADRANT_SELECTION_CONTRACT } from './hybrid-quadrant-selection.mjs'

// Synthetic bounded EP64-shaped fixture; market numbers are deliberately distinctive.
// No production or mutable review workspace dependency is needed for these negative checks.
const windows = { evaluation: { start: '2026-10-12', end: '2026-10-16' }, price: { start: '2026-10-08', end: '2026-10-16' } }
function fixture() {
  const refs = Object.fromEntries(['owner', 'ig_posts', 'public_card3', 'public_card4', 'official', 'news'].map(key => [key, `ep64/review/${key}.raw`]))
  const card = {
    episode: 'EP64', draft: true, canonical_frozen_calls_sha256: null, q4_disclosure: null,
    generated_from: { 'research-mainline-shadow-issuance.json': 'a'.repeat(64) },
    q1_research_issuance: { state: 'CASH' },
    dates: { drafted_at: '2026-10-16T12:00:00+08:00', actual_start: '2026-10-12', price_start: '2026-10-08', as_of: '2026-10-16', selection_slot_date: '2026-10-16', prediction_start: '2026-10-19', prediction_end: '2026-10-23', prediction_sessions: ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23'] },
    ranking: [{ code: '6278', name: '台表科', status: '新訊號', quadrant: 2, market: '上市', industry: '合成', foreign_lots: 98765, trust_lots: 65432, adjusted_return_pct: 87.654 }],
    score: { source_episode: 'EP62', items: [{ stock: '6672 合成乙', slot: '原公開判斷', verdict: '失準', excess_pp: 54.321, published_return_pct: 43.219, return_basis: 'previous_close_to_friday_close_total_return' }] },
    hybrid_selection_authority: { contract_version: HYBRID_QUADRANT_SELECTION_CONTRACT, copy_bindings: { cover_q1_count: { value: 0 }, cover_non_q1_count: { value: 1 }, cover_kicker: { value: 63.2 } } },
  }
  const original = Buffer.from(JSON.stringify(card))
  const view = { schema_version: QUALITATIVE_SCHEMA, evaluation_disposition: { schema_version:'ep64-reviewed-evaluation-v1', mode:'disclosure_only', evaluation_eligible:false }, original_card_ref: 'ep64/review/original.json', publication: { source_episode: 'EP62', published_at: '2026-10-13T01:04:23+08:00', post_url: 'https://www.instagram.com/p/DeZuj6fIyn1/', disposition: 'not_scored_late_publication' }, evidence_refs: refs, attention: { code: '6278', event_date: '2026-10-15', news_date: '2026-10-16', kind: 'twse_attention' }, roster_codes: ['6278'] }
  for (const ref of [view.original_card_ref, ...Object.values(refs)]) card.generated_from[ref] = 'b'.repeat(64)
  card.reviewed_presentation = view
  const jpeg = Buffer.alloc(10001); jpeg[0] = 0xff; jpeg[1] = 0xd8
  const sources = { 'research-mainline-shadow-issuance.json': Buffer.from(JSON.stringify({episode:'ep64',status:'FROZEN',selection_date:'2026-10-16',calls:[{kind:'CASH'}]})), [view.original_card_ref]: original, [refs.owner]: Buffer.from('## 本人回答\n沒有 2026-10-12(Mon) 開盤前的其他公開版本'), [refs.ig_posts]: Buffer.from(JSON.stringify([{ url: view.publication.post_url, published_at_taipei: '2026-10-13(Tue) 01:04:23 +0800', children: [{}, {}, {}, {}] }])), [refs.public_card3]: jpeg, [refs.public_card4]: jpeg, [refs.official]: Buffer.from(JSON.stringify({ stat: 'OK', fields: ['注意交易資訊'], data: [[1, '6278', '台表科', '1', '合成注意交易資訊', '115.10.15']] })), [refs.news]: Buffer.from('時報新聞 2026-10-16 台表科(6278)於15日遭證交所列入注意股') }
  return { card, view, sources, load: key => sources[key] }
}

test('qualitative publication source binding keeps baseline intact and removes all original metrics from every visible role', () => {
  const { card, view, load } = fixture()
  assert.equal(validateFridayQualitative(card, windows), view)
  verifyFridayQualitativeSources(card, view, load)
  const before = structuredClone(card)
  const html = renderFridayCarouselHtml(card, { revealWindows: windows })
  const visible = html.replace(/<style[\s\S]*?<\/style>/gu, '').replace(/<[^>]*>/gu, ' ')
  for (const value of ['98,765', '65,432', '87.7%', '54.3', '43.2%', '63%']) assert.ok(!visible.includes(value), `unsupported metric leaked: ${value}`)
  assert.match(visible, /本週不計分/u)
  assert.match(visible, /2026-10-13\(Tue\) 01:04/u)
  assert.match(visible, /2026-10-15\(Thu\).*列注意股/u)
  assert.equal((html.match(/data-stock-code="6278"/gu) ?? []).length, 1)
  assert.equal((html.match(/class="quad qualitative-neutral"/gu) ?? []).length, 4)
  assert.doesNotMatch(html, /class="q-stock"|data-source-preview="true"/u)
  assert.deepEqual(card, before)
})

test('rejects invented claims, extra ranking, scoring and CSS instructions', () => {
  for (const [key, value] of [['claims', ['buy']], ['ranking', ['6278']], ['score', '中'], ['color', 'gold']]) {
    const { card, view } = fixture(); view[key] = value
    assert.throws(() => validateFridayQualitative(card, windows), /keys differ/u)
  }
})

test('rejects missing or reordered roster provenance and false CASH', () => {
  const { card, view } = fixture(); view.roster_codes = []
  assert.throws(() => validateFridayQualitative(card, windows), /exact order/u)
  view.roster_codes = ['6278']; card.q1_research_issuance.state = 'MISSED_ISSUANCE'
  assert.throws(() => validateFridayQualitative(card, windows), /verified CASH/u)
})

test('rejects backdated publication and score reinterpretation', () => {
  const { card, view } = fixture(); view.publication.published_at = '2026-10-12T08:59:59+08:00'
  assert.throws(() => validateFridayQualitative(card, windows), /not after/u)
  view.publication.published_at = '2026-10-13T01:04:23+08:00'; view.publication.disposition = '中'
  assert.throws(() => validateFridayQualitative(card, windows), /disposition/u)
})

test('rejects tampering original numeric values even when displayed values are withheld', () => {
  const { card, view, load } = fixture(); card.ranking[0].foreign_lots++
  assert.throws(() => verifyFridayQualitativeSources(card, view, load), /original card values changed/u)
})

test('rejects official wrong year, missing news date and mismatched stock', () => {
  for (const altered of ['114.10.15', '115.10.16', '115.10.14']) {
    const { card, view, sources, load } = fixture()
    sources[view.evidence_refs.official] = Buffer.from(load(view.evidence_refs.official).toString().replace('115.10.15', altered))
    assert.throws(() => verifyFridayQualitativeSources(card, view, load), /official attention row or year/u)
  }
  const { card, view, sources, load } = fixture()
  sources[view.evidence_refs.news] = Buffer.from('時報新聞 2025-10-16 台表科(6278)於15日遭證交所列入注意股')
  assert.throws(() => verifyFridayQualitativeSources(card, view, load), /dated news/u)
})

test('rejects IG metadata different time and missing actual public image bytes', () => {
  const { card, view, sources, load } = fixture()
  sources[view.evidence_refs.ig_posts] = Buffer.from(load(view.evidence_refs.ig_posts).toString().replace('01:04:23', '01:04:24'))
  assert.throws(() => verifyFridayQualitativeSources(card, view, load), /IG publication/u)
  const f = fixture(); f.sources[f.view.evidence_refs.public_card3] = Buffer.from('image unavailable')
  assert.throws(() => verifyFridayQualitativeSources(f.card, f.view, f.load), /JPEG missing/u)
})


test('rejects unissued or stock issuance even when card claims CASH', () => {
  const { card, view, sources, load } = fixture()
  sources['research-mainline-shadow-issuance.json'] = Buffer.from(JSON.stringify({episode:'ep64',status:'FROZEN',selection_date:'2026-10-16',calls:[{kind:'STOCK'}]}))
  assert.throws(() => verifyFridayQualitativeSources(card, view, load), /does not establish CASH/u)
})


test('real browser detects removed CJK stack and unused Gloock, corrected bundled view has zero system painted fonts', async () => {
  const { card } = fixture()
  const html = renderFridayCarouselHtml(card, { revealWindows: windows })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-qualitative-font-'))
  const browser = await chromium.launch(playwrightLaunchOptions(chromium))
  try {
    const results = []
    for (const broken of [true, false]) {
      const source = broken ? html.replace(/\.top \.pg,\.qualitative-neutral \.quad-label\{[^}]+\}\.qualitative-foot,\.register-note\{[^}]+\}/u, '').replace(/<script>document\.fonts\.load\('48px Gloock','0123456789'\)<\/script>/u, '').replaceAll("'PlexMonoB','Noto Sans TC',monospace", "'PlexMonoB',monospace").replaceAll("'PlexMono','Noto Sans TC',monospace", "'PlexMono',monospace") : html
      const file = path.join(dir, broken ? 'broken.html' : 'fixed.html'); fs.writeFileSync(file, source)
      const page = await browser.newPage()
      const tracker = await installCardFontResourceTracker(page)
      await page.goto(`file://${file}`, { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)
      results.push({ integrity: await readCardFontIntegrity(page, tracker), fonts: await page.evaluate(() => [...document.fonts].map(face => ({family: face.family, status: face.status}))) })
      await page.close()
    }
    assert.ok(results[0].integrity.platformFonts.some(font => !font.isCustomFont), 'negative control must expose actual system-painted glyphs')
    assert.ok(results[0].fonts.some(font => font.family === 'Gloock' && font.status === 'unloaded'))
    assert.deepEqual(results[1].integrity.platformFonts.filter(font => !font.isCustomFont), [])
    assert.ok(results[1].fonts.every(font => font.status === 'loaded'))
    assert.deepEqual(results[1].integrity.dynamicFontFaces, [])
    const gloock = results[1].integrity.localFonts.find(font => font.url.endsWith('/Gloock-Regular.ttf'))
    assert.equal(gloock.sha256, crypto.createHash('sha256').update(fs.readFileSync(new URL(gloock.url))).digest('hex'))
    assert.equal(results[1].integrity.remoteResources.length, 0)
  } finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }) }
})


test('R2 missing per-stock evidence leaves exact blank cells, with no row-index claims or explanatory subtitles', () => {
  const { card } = fixture()
  card.ranking.push({ code: '8210', name: '合成未證', status: '原分類', quadrant: 3, market: '上市', industry: '合成', foreign_lots: -9876, trust_lots: -6543, adjusted_return_pct: -12.345 })
  card.reviewed_presentation.roster_codes.push('8210')
  card.hybrid_selection_authority.copy_bindings.cover_non_q1_count.value = 2
  const html = renderFridayCarouselHtml(card, { revealWindows: windows })
  const row = html.match(/<tr data-stock-code="8210"[^>]*>([\s\S]*?)<\/tr>/u)[1]
  assert.equal((row.match(/<td><\/td>/gu) ?? []).length, 2)
  assert.doesNotMatch(row, /原觀察|同向|一致|買盤|轉強|是否|？/u)
  assert.match(html, /下週觀察名單/u)
  assert.doesNotMatch(html, /改看下週驗證點|公開時已進入觀察週|原條件 · 下週檢查點/u)
  assert.match(html, /2026-10-15\(Thu\)<br>列注意股/u)
  assert.match(html, /注意股後，成交熱度會降溫嗎？/u)
  assert.deepEqual(card.score.items.map(row => row.verdict), ['失準'])
})

test('C1 publication-only view cannot omit the explicit evaluation disposition', () => {
  const { card } = fixture()
  delete card.reviewed_presentation.evaluation_disposition
  assert.throws(() => validateFridayQualitative(card, windows), /evaluation_disposition/u)
})

test('C1 rejects scored or directional evaluation in a neutral public view', () => {
  for (const disposition of [
    { schema_version:'ep64-reviewed-evaluation-v1', mode:'directional', evaluation_eligible:false },
    { schema_version:'ep64-reviewed-evaluation-v1', mode:'disclosure_only', evaluation_eligible:true },
    { schema_version:'fake', mode:'disclosure_only', evaluation_eligible:false },
    { schema_version:'ep64-reviewed-evaluation-v1', mode:'disclosure_only', evaluation_eligible:false, profile:'q2-no-chase' },
  ]) {
    const { card } = fixture(); card.reviewed_presentation.evaluation_disposition = disposition
    assert.throws(() => validateFridayQualitative(card, windows), /evaluation_disposition/u)
  }
})


test('C2 shared evaluator projects the two late Q4 exclusions without changing the original payload or printing history', () => {
  const { card } = fixture()
  const originalRow = card.ranking[0]
  const ids = ['6278','8210','3131','6526','8112']
  card.ranking = ids.map((code,index) => ({...originalRow,code,name:`合成${index}`,quadrant:[2,3,3,4,4][index]}))
  card.reviewed_presentation.roster_codes = ids
  card.hybrid_selection_authority.copy_bindings.cover_non_q1_count.value = 5
  const callIds = ['EP62-6672','EP62-4979','EP62-6488','EP62-4763','EP62-4915']
  card.score.items = callIds.map((call_id,index) => ({...card.score.items[0],call_id,stock:`${call_id.split('-')[1]} 合成舊${index}`}))
  const pins = JSON.parse(fs.readFileSync(new URL('./ep64-reviewed-historical-pins.json', import.meta.url)))
  card.q4_disclosure = {
    record_source: { published_calls: Object.keys(pins.files).filter(key => key.endsWith('/published-calls.json')), verdicts: Object.keys(pins.files).filter(key => key.endsWith('/verdicts.computed.json')) },
    historical_record:{published_count:26,opened_count:26,pending_count:0,tie_count:3,hit_count:16,miss_count:7,effective_denominator:23},
    opened_pairs:[...Array.from({length:12},(_,pair)=>({episode:`EP${38+pair*2}`,calls:Array.from({length:2},(_,column)=>{const index=pair*2+column;return {call_id:`EP${38+pair*2}-${9900+index}`,verdict:index<14?'中':index<17?'平手':'失準',verdict_file:`ep${40+pair*2}/verdicts.computed.json`}})})),{episode:'EP62',calls:[{call_id:'EP62-4763',verdict:'中',verdict_file:'ep64/verdicts.computed.json'},{call_id:'EP62-4915',verdict:'中',verdict_file:'ep64/verdicts.computed.json'}]}],
    card_copy:'合成原始統計26筆16中',
  }
  for (const key of ['ep62/published-calls.json','scoring-population.json','verdicts.computed.json']) card.generated_from[key] = 'c'.repeat(64)
  const before = structuredClone(card)
  const evaluation = deriveReviewedEvaluation(card)
  assert.deepEqual(evaluation.current_issuance.formal_call_ids, [])
  assert.deepEqual(evaluation.current_issuance.observation_codes, ids)
  assert.equal(evaluation.current_issuance.evaluation_eligible, false)
  assert.deepEqual(evaluation.historical_exclusion.call_ids, callIds)
  assert.equal(evaluation.q4_disclosure.historical_record.published_count, 24)
  assert.equal(evaluation.q4_disclosure.historical_record.hit_count, 14)
  const html = renderFridayCarouselHtml({...card,q4_disclosure:evaluation.q4_disclosure}, {revealWindows:windows})
  assert.doesNotMatch(html, /合成原始統計26筆16中|歷史 24 筆/u)
  assert.deepEqual(card, before)
})

test('R3 Q1 stays one short conclusion and all four public quadrant names match the canonical lock without questions', () => {
  const { card } = fixture()
  const html = renderFridayCarouselHtml(card, { revealWindows: windows })
  const fourth = html.match(/<section class="card dark" data-role="quadrants">([\s\S]*?)<\/section>/u)[1]
  const panels = [...fourth.matchAll(/<article[^>]*>([\s\S]*?)<\/article>/gu)].map(match => match[1]).join('')
  assert.doesNotMatch(panels, /qualitative-check|是否|能否|？/u)
  for (const label of ['① 埋伏股','② 法人買＋價已噴','③ 外資投信雙賣＋股價貼近大盤','④ 外資投信對做／背離']) assert.ok(fourth.includes(label), label)
  assert.doesNotMatch(fourth, /q-stock|歷史|24 筆|26 筆/u)
  assert.match(fourth, /<h3>不選股<\/h3>/u)
  assert.match(html, /注意股後，成交熱度會降溫嗎？/u)
})
test('formal score card paints CJK dates and quadrant labels with bundled fonts only',async()=>{
 const {card}=fixture()
 card.reviewed_presentation.evaluation_disposition={schema_version:'ep64-reviewed-evaluation-v2',mode:'formal_scoring',evaluation_eligible:true}
 card.reviewed_presentation.publication.disposition='scored_per_owner'
 const html=renderFridayCarouselHtml(card,{revealWindows:windows}),dir=fs.mkdtempSync(path.join(os.tmpdir(),'formal-score-font-'))
 const browser=await chromium.launch(playwrightLaunchOptions(chromium))
 try {
  const file=path.join(dir,'formal.html');fs.writeFileSync(file,html)
  const page=await browser.newPage(),tracker=await installCardFontResourceTracker(page)
  await page.goto(`file://${file}`,{waitUntil:'networkidle'});await page.evaluate(()=>document.fonts.ready)
  const integrity=await readCardFontIntegrity(page,tracker)
  assert.deepEqual(integrity.platformFonts.filter(font=>!font.isCustomFont),[])
  assert.deepEqual(integrity.dynamicFontFaces,[]);assert.deepEqual(integrity.remoteResources,[])
 } finally {await browser.close();fs.rmSync(dir,{recursive:true,force:true})}
})
